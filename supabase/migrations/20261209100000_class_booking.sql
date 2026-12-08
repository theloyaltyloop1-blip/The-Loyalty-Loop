-- Free class booking, stage 1. NOT applied yet (needs the owner's yes).
--
-- Additive only: two new tables, new functions, nothing old is changed or
-- dropped, so shopper 1.0.1 to 1.0.3 and Business 1.0.1 and 1.0.2 behave exactly
-- as before (they never read these tables).
--
--   shop_classes    a class or session a shop puts on (UTC times, London wall time
--                   kept in `timezone` so weekly repeats survive a clock change)
--   class_bookings  one row per booking; one live booking per shopper per class
--
-- Nobody writes these tables directly. Shoppers and owners go through the
-- functions below, which take the user from the session (auth.uid()), lock the
-- class row so two taps cannot overbook, and enforce the rules.
-- Reminders: claim_due_class_reminders() (service role only) is called by the
-- send-class-reminders function; its cron job is a separate file, also not applied.

-- ---------------------------------------------------------------------
-- Tables

create table public.shop_classes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  series_id uuid,
  title text not null check (char_length(btrim(title)) between 2 and 80),
  description text check (description is null or char_length(description) <= 500),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null default 'Europe/London',
  capacity integer not null check (capacity between 1 and 200),
  -- Shoppers may cancel until this many hours before the start.
  cancel_cutoff_hours integer not null default 2 check (cancel_cutoff_hours between 0 and 168),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shop_classes_times_check check (ends_at > starts_at and ends_at <= starts_at + interval '12 hours')
);

create index shop_classes_business_start_idx on public.shop_classes (business_id, starts_at);
create index shop_classes_series_idx on public.shop_classes (series_id) where series_id is not null;

create table public.class_bookings (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.shop_classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'booked' check (status in ('booked', 'cancelled', 'attended', 'no_show')),
  booked_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by is null or cancelled_by in ('shopper', 'shop')),
  attended_at timestamptz,
  reminder_sent_at timestamptz,
  stamp_transaction_id uuid,
  updated_at timestamptz not null default now()
);

-- One live booking per shopper per class (a cancelled one may be booked again).
create unique index class_bookings_one_live
  on public.class_bookings (class_id, user_id)
  where status <> 'cancelled';
create index class_bookings_user_idx on public.class_bookings (user_id, booked_at desc);
create index class_bookings_class_idx on public.class_bookings (class_id);
create index class_bookings_reminder_idx on public.class_bookings (class_id) where status = 'booked' and reminder_sent_at is null;

-- ---------------------------------------------------------------------
-- Access rules (RLS). Read only; every write goes through a function.

alter table public.shop_classes enable row level security;
alter table public.class_bookings enable row level security;

revoke all on public.shop_classes from anon, authenticated;
revoke all on public.class_bookings from anon, authenticated;
grant select on public.shop_classes to authenticated;
grant select on public.class_bookings to authenticated;

-- Shoppers: classes of shops that are live (the same rule as the shop list).
-- Owners and active staff of the shop, and admins, see all of the shop's classes.
create policy shop_classes_select on public.shop_classes for select to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = shop_classes.business_id
        and (
          (b.is_active and b.approval_status = 'approved')
          or b.owner_id = (select auth.uid())
          or public.is_active_staff_of(b.id, (select auth.uid()))
        )
    )
    or public.has_role((select auth.uid()), 'admin')
  );

-- Bookings: your own, plus the shop's owner (and admins) see their shop's.
create policy class_bookings_select on public.class_bookings for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.shop_classes c
      join public.businesses b on b.id = c.business_id
      where c.id = class_bookings.class_id and b.owner_id = (select auth.uid())
    )
    or public.has_role((select auth.uid()), 'admin')
  );

-- ---------------------------------------------------------------------
-- Helpers (not callable by the apps)

create or replace function public.class_local_to_utc(_date date, _time time, _tz text)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select (_date + _time) at time zone _tz
$$;

revoke execute on function public.class_local_to_utc(date, time, text) from public, anon, authenticated;

create or replace function public.class_time_text(_at timestamptz, _tz text)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(_at at time zone _tz, 'FMDy FMDD Mon') || ' at ' || lower(to_char(_at at time zone _tz, 'FMHH12:MIAM'))
$$;

revoke execute on function public.class_time_text(timestamptz, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Owner: add classes (optionally repeating weekly)

create or replace function public.create_class(
  _business_id uuid,
  _title text,
  _description text,
  _local_date date,
  _local_start time,
  _duration_minutes integer,
  _capacity integer,
  _cancel_cutoff_hours integer default 2,
  _repeat_weeks integer default 0
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _tz constant text := 'Europe/London';
  _series uuid;
  _n integer;
  _start timestamptz;
  _made integer := 0;
begin
  if _caller is null or not exists (
    select 1 from public.businesses b where b.id = _business_id and b.owner_id = _caller
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if _local_date is null or _local_start is null or _duration_minutes is null or _capacity is null
     or _duration_minutes not between 10 and 720 then
    raise exception 'invalid_arguments';
  end if;
  if _repeat_weeks is null or _repeat_weeks not between 0 and 26 then
    raise exception 'invalid_arguments';
  end if;
  if (select count(*) from public.shop_classes c
        where c.business_id = _business_id and c.cancelled_at is null and c.starts_at > now()) + _repeat_weeks + 1 > 300 then
    raise exception 'too_many_classes';
  end if;
  if public.class_local_to_utc(_local_date, _local_start, _tz) <= now() then
    raise exception 'class_in_past';
  end if;

  _series := case when _repeat_weeks > 0 then gen_random_uuid() else null end;
  for _n in 0.._repeat_weeks loop
    -- Same London wall time every week, whichever side of a clock change it falls.
    _start := public.class_local_to_utc(_local_date + _n * 7, _local_start, _tz);
    insert into public.shop_classes (business_id, series_id, title, description, starts_at, ends_at, timezone, capacity, cancel_cutoff_hours)
    values (
      _business_id, _series, btrim(_title), nullif(btrim(coalesce(_description, '')), ''),
      _start, _start + make_interval(mins => _duration_minutes), _tz, _capacity, _cancel_cutoff_hours
    );
    _made := _made + 1;
  end loop;
  return _made;
end;
$$;

-- ---------------------------------------------------------------------
-- Owner: change one class

create or replace function public.update_class(
  _class_id uuid,
  _title text,
  _description text,
  _local_date date,
  _local_start time,
  _duration_minutes integer,
  _capacity integer,
  _cancel_cutoff_hours integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _class public.shop_classes;
  _start timestamptz;
  _booked integer;
  _moved boolean;
begin
  select c.* into _class from public.shop_classes c
    join public.businesses b on b.id = c.business_id
    where c.id = _class_id and b.owner_id = _caller
    for update of c;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if _class.cancelled_at is not null then raise exception 'class_cancelled'; end if;
  if _class.starts_at <= now() then raise exception 'class_started'; end if;
  if _local_date is null or _local_start is null or _duration_minutes is null or _capacity is null
     or _duration_minutes not between 10 and 720 then
    raise exception 'invalid_arguments';
  end if;
  _start := public.class_local_to_utc(_local_date, _local_start, _class.timezone);
  if _start <= now() then raise exception 'class_in_past'; end if;

  select count(*) into _booked from public.class_bookings where class_id = _class_id and status <> 'cancelled';
  if _capacity < _booked then raise exception 'capacity_below_booked' using detail = _booked::text; end if;

  _moved := _start <> _class.starts_at;
  update public.shop_classes
    set title = btrim(_title), description = nullif(btrim(coalesce(_description, '')), ''),
        starts_at = _start, ends_at = _start + make_interval(mins => _duration_minutes),
        capacity = _capacity, cancel_cutoff_hours = _cancel_cutoff_hours, updated_at = now()
    where id = _class_id;

  if _moved then
    -- Booked shoppers hear about a new time. A reminder is sent again for it.
    update public.class_bookings set reminder_sent_at = null, updated_at = now()
      where class_id = _class_id and status = 'booked';
    insert into public.notifications (user_id, business_id, kind, title, body, link)
    select b.user_id, _class.business_id, 'system', 'Class time changed',
           btrim(_title) || ' is now ' || public.class_time_text(_start, _class.timezone) || '. You can still cancel from My bookings.',
           'class:' || _class_id
    from public.class_bookings b where b.class_id = _class_id and b.status = 'booked';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Owner: cancel one class, or this and every later class in its weekly series.
-- Booked shoppers get a notice (a notification row; the function
-- send-class-reminders pushes it).

create or replace function public.cancel_class(_class_id uuid, _scope text default 'one')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _class public.shop_classes;
  _ids uuid[];
  _notified integer := 0;
begin
  if _scope not in ('one', 'following') then raise exception 'invalid_arguments'; end if;
  select c.* into _class from public.shop_classes c
    join public.businesses b on b.id = c.business_id
    where c.id = _class_id and b.owner_id = _caller
    for update of c;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if _class.cancelled_at is not null then raise exception 'class_cancelled'; end if;

  select coalesce(array_agg(c.id), '{}') into _ids from public.shop_classes c
    where c.cancelled_at is null and c.starts_at > now()
      and (c.id = _class_id
           or (_scope = 'following' and _class.series_id is not null and c.series_id = _class.series_id and c.starts_at >= _class.starts_at));
  if array_length(_ids, 1) is null then raise exception 'class_started'; end if;

  update public.shop_classes set cancelled_at = now(), updated_at = now() where id = any(_ids);

  with hit as (
    update public.class_bookings
      set status = 'cancelled', cancelled_at = now(), cancelled_by = 'shop', updated_at = now()
      where class_id = any(_ids) and status = 'booked'
      returning user_id, class_id
  ), ins as (
    insert into public.notifications (user_id, business_id, kind, title, body, link)
    select h.user_id, c.business_id, 'system', 'Class cancelled',
           c.title || ' on ' || public.class_time_text(c.starts_at, c.timezone) || ' has been cancelled by the shop.',
           'class:' || c.id
    from hit h join public.shop_classes c on c.id = h.class_id
    returning 1
  )
  select count(*) into _notified from ins;

  return jsonb_build_object('classes', array_length(_ids, 1), 'notified', _notified);
end;
$$;

-- ---------------------------------------------------------------------
-- Owner: the list, with how many places are taken. Past classes only if asked.

create or replace function public.owner_classes(_business_id uuid, _include_past boolean default false)
returns table (
  id uuid, series_id uuid, title text, description text, starts_at timestamptz, ends_at timestamptz,
  timezone text, capacity integer, cancel_cutoff_hours integer, cancelled_at timestamptz, taken integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b where b.id = _business_id and b.owner_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select c.id, c.series_id, c.title, c.description, c.starts_at, c.ends_at, c.timezone, c.capacity,
           c.cancel_cutoff_hours, c.cancelled_at,
           (select count(*)::integer from public.class_bookings k where k.class_id = c.id and k.status <> 'cancelled')
    from public.shop_classes c
    where c.business_id = _business_id
      and (case when _include_past then c.starts_at < now() else c.ends_at >= now() end)
    order by case when _include_past then null else c.starts_at end asc, c.starts_at desc
    limit 200;
end;
$$;

create or replace function public.class_attendees(_class_id uuid)
returns table (booking_id uuid, user_id uuid, first_name text, status text, booked_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.shop_classes c join public.businesses b on b.id = c.business_id
    where c.id = _class_id and b.owner_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select k.id, k.user_id, coalesce(nullif(btrim(p.first_name), ''), 'Customer'), k.status, k.booked_at
    from public.class_bookings k
    left join public.profiles p on p.id = k.user_id
    where k.class_id = _class_id and k.status <> 'cancelled'
    order by k.booked_at;
end;
$$;

-- ---------------------------------------------------------------------
-- Owner: mark attended or no-show. Attended gives the shop's normal stamp by
-- the same path as a scan: one insert into transactions (type 'stamp'), which
-- runs handle_stamp_transaction and every other guard exactly as a scan does.
-- The booking id is the client_ref, so it can never be stamped twice.
-- Spend shops (pounds, tiers, points) record the visit but add no stamp: a
-- free class has no amount to record.

create or replace function public.mark_class_attendance(_booking_id uuid, _attended boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _b public.class_bookings;
  _class public.shop_classes;
  _biz public.businesses;
  _tx uuid;
  _awarded boolean := false;
  _reason text;
begin
  select k.* into _b from public.class_bookings k where k.id = _booking_id;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  select c.* into _class from public.shop_classes c where c.id = _b.class_id for update;
  select b.* into _biz from public.businesses b where b.id = _class.business_id and b.owner_id = _caller;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;

  select k.* into _b from public.class_bookings k where k.id = _booking_id for update;
  if _b.status = 'cancelled' then raise exception 'booking_cancelled'; end if;
  if _class.cancelled_at is not null then raise exception 'class_cancelled'; end if;
  if _class.starts_at > now() then raise exception 'class_not_started'; end if;
  if _b.status = 'attended' then
    if _attended then return jsonb_build_object('status', 'attended', 'stamp_awarded', _b.stamp_transaction_id is not null, 'reason', null); end if;
    raise exception 'already_attended';
  end if;

  if not _attended then
    update public.class_bookings set status = 'no_show', updated_at = now() where id = _booking_id;
    return jsonb_build_object('status', 'no_show', 'stamp_awarded', false, 'reason', null);
  end if;

  if public.reward_model_records_spend(_biz.reward_model) then
    _reason := 'spend_shop';
  elsif not exists (select 1 from public.memberships m where m.user_id = _b.user_id and m.business_id = _biz.id) then
    _reason := 'not_a_member';
  else
    begin
      insert into public.transactions (user_id, business_id, type, value, client_ref)
      values (_b.user_id, _biz.id, 'stamp', 1, _b.id)
      returning id into _tx;
      _awarded := true;
    exception when others then
      -- The visit is still recorded; the owner is told the stamp did not go in.
      _reason := 'stamp_failed';
      _tx := null;
    end;
  end if;

  update public.class_bookings
    set status = 'attended', attended_at = now(), stamp_transaction_id = _tx, updated_at = now()
    where id = _booking_id;
  return jsonb_build_object('status', 'attended', 'stamp_awarded', _awarded, 'reason', _reason);
end;
$$;

-- ---------------------------------------------------------------------
-- Shopper: upcoming classes of one shop, with places left and my own booking.

create or replace function public.upcoming_classes(_business_id uuid, _limit integer default 30)
returns table (
  id uuid, title text, description text, starts_at timestamptz, ends_at timestamptz, timezone text,
  capacity integer, spaces_left integer, cancel_cutoff_hours integer, my_booking_id uuid, my_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.businesses b
    where b.id = _business_id and ((b.is_active and b.approval_status = 'approved') or b.owner_id = auth.uid())
  ) then
    return;
  end if;
  return query
    select c.id, c.title, c.description, c.starts_at, c.ends_at, c.timezone, c.capacity,
           greatest(c.capacity - (select count(*)::integer from public.class_bookings k where k.class_id = c.id and k.status <> 'cancelled'), 0),
           c.cancel_cutoff_hours, mine.id, mine.status
    from public.shop_classes c
    left join public.class_bookings mine on mine.class_id = c.id and mine.user_id = auth.uid() and mine.status <> 'cancelled'
    where c.business_id = _business_id and c.cancelled_at is null and c.starts_at > now()
    order by c.starts_at
    limit least(greatest(coalesce(_limit, 30), 1), 60);
end;
$$;

-- ---------------------------------------------------------------------
-- Shopper: book. The class row is locked first, so two taps on the last place
-- queue up and the second one is told the class is full.

create or replace function public.book_class(_class_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _class public.shop_classes;
  _taken integer;
  _id uuid;
begin
  if _caller is null then raise exception 'not_signed_in' using errcode = '42501'; end if;

  select c.* into _class from public.shop_classes c
    join public.businesses b on b.id = c.business_id and b.is_active and b.approval_status = 'approved'
    where c.id = _class_id
    for update of c;
  if not found then raise exception 'class_not_found'; end if;
  if _class.cancelled_at is not null then raise exception 'class_cancelled'; end if;
  if _class.starts_at <= now() then raise exception 'class_started'; end if;
  if not exists (select 1 from public.memberships m where m.user_id = _caller and m.business_id = _class.business_id) then
    raise exception 'not_a_member';
  end if;
  if exists (select 1 from public.class_bookings k where k.class_id = _class_id and k.user_id = _caller and k.status <> 'cancelled') then
    raise exception 'already_booked';
  end if;

  select count(*) into _taken from public.class_bookings k where k.class_id = _class_id and k.status <> 'cancelled';
  if _taken >= _class.capacity then raise exception 'class_full'; end if;

  insert into public.class_bookings (class_id, user_id) values (_class_id, _caller) returning id into _id;
  return jsonb_build_object('booking_id', _id, 'spaces_left', _class.capacity - _taken - 1);
end;
$$;

-- Shopper: cancel, until the class's cut-off.

create or replace function public.cancel_booking(_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _b public.class_bookings;
  _class public.shop_classes;
begin
  if _caller is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select k.* into _b from public.class_bookings k where k.id = _booking_id and k.user_id = _caller;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  select c.* into _class from public.shop_classes c where c.id = _b.class_id for update;
  select k.* into _b from public.class_bookings k where k.id = _booking_id for update;
  if _b.status = 'cancelled' then return; end if;               -- already done: fine
  if _b.status <> 'booked' then raise exception 'too_late'; end if;
  if _class.starts_at - make_interval(hours => _class.cancel_cutoff_hours) <= now() then
    raise exception 'too_late' using detail = _class.cancel_cutoff_hours::text;
  end if;
  update public.class_bookings
    set status = 'cancelled', cancelled_at = now(), cancelled_by = 'shopper', updated_at = now()
    where id = _booking_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Reminders. Called by the send-class-reminders function (service role). One
-- reminder, 3 hours before: early enough to get ready and travel, late enough
-- to be remembered. A booking made inside those 3 hours gets none (they just
-- booked). Each booking is claimed once (reminder_sent_at), so a repeat run
-- never sends twice.

create or replace function public.claim_due_class_reminders(_lead interval default interval '3 hours')
returns table (user_id uuid, business_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    update public.class_bookings k
      set reminder_sent_at = now()
      from public.shop_classes c
      where c.id = k.class_id and k.status = 'booked' and k.reminder_sent_at is null
        and c.cancelled_at is null and c.starts_at > now() and c.starts_at <= now() + _lead
        and k.booked_at <= c.starts_at - _lead
      returning k.user_id as uid, c.business_id as bid, c.id as cid, c.title as ctitle, c.starts_at as cstart, c.timezone as ctz
  ), ins as (
    insert into public.notifications (user_id, business_id, kind, title, body, link)
    select d.uid, d.bid, 'system', 'Class reminder',
           d.ctitle || ' at ' || (select b.name from public.businesses b where b.id = d.bid) || ' starts ' || public.class_time_text(d.cstart, d.ctz) || '.',
           'class:' || d.cid
    from due d
    returning 1
  )
  select distinct d.uid, d.bid from due d;
end;
$$;

create or replace function public.class_reminders_secret_ok(_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _secret is not null
    and length(_secret) >= 32
    and exists (
      select 1 from vault.decrypted_secrets s
      where s.name = 'class_reminders_secret' and s.decrypted_secret = _secret
    )
$$;

-- ---------------------------------------------------------------------
-- Who may run what.

revoke execute on function
  public.create_class(uuid, text, text, date, time, integer, integer, integer, integer),
  public.update_class(uuid, text, text, date, time, integer, integer, integer),
  public.cancel_class(uuid, text),
  public.owner_classes(uuid, boolean),
  public.class_attendees(uuid),
  public.mark_class_attendance(uuid, boolean),
  public.upcoming_classes(uuid, integer),
  public.book_class(uuid),
  public.cancel_booking(uuid),
  public.claim_due_class_reminders(interval),
  public.class_reminders_secret_ok(text)
from public, anon, authenticated;

grant execute on function
  public.create_class(uuid, text, text, date, time, integer, integer, integer, integer),
  public.update_class(uuid, text, text, date, time, integer, integer, integer),
  public.cancel_class(uuid, text),
  public.owner_classes(uuid, boolean),
  public.class_attendees(uuid),
  public.mark_class_attendance(uuid, boolean),
  public.upcoming_classes(uuid, integer),
  public.book_class(uuid),
  public.cancel_booking(uuid)
to authenticated;

grant execute on function public.claim_due_class_reminders(interval), public.class_reminders_secret_ok(text) to service_role;
