-- Table bookings, phase 1 (OpenTable-style, request first). NOT applied yet
-- (needs the owner's yes).
--
-- Additive only: two new tables and new functions. Nothing old is changed, so
-- every app version already on phones behaves exactly as before (they never
-- read these tables). Class booking tables stay as they are, unused.
--
--   table_settings  one row per shop: the switch and the booking rules
--   table_bookings  one row per request; the shop confirms or declines each one
--
-- Nobody writes these tables directly. Shoppers, owners and active staff go
-- through the functions below, which take the user from the session
-- (auth.uid()), lock the shop's settings row so two requests cannot overbook a
-- slot, and enforce the rules. Times are London wall time, like classes.
--
-- Push: a new request pushes the owner; confirm, decline and a shop
-- cancellation push the shopper; a shopper cancelling a confirmed table
-- pushes the owner. Each is a notifications row (kind 'system', link
-- 'table_booking:<id>') sent by send-user-push's booking route, authorised by
-- the existing SHOP_REQUEST_NOTIFY_SECRET in the vault (same as review prompts).
-- Deploy send-user-push BEFORE applying this migration, or the rows stay
-- unsent (nothing breaks).
--
-- Function names avoid the class functions: public.cancel_booking(uuid)
-- already exists for classes, so the table one is cancel_table_booking.

-- ---------------------------------------------------------------------
-- Tables

create table public.table_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  enabled boolean not null default false,
  slot_minutes integer not null default 30 check (slot_minutes in (15, 30, 45, 60, 90, 120)),
  covers_per_slot integer not null default 10 check (covers_per_slot between 1 and 500),
  max_party_size integer not null default 6 check (max_party_size between 1 and 50),
  booking_window_days integer not null default 30 check (booking_window_days between 1 and 180),
  cancel_cutoff_hours integer not null default 2 check (cancel_cutoff_hours between 0 and 72),
  updated_at timestamptz not null default now()
);

create table public.table_bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  party_size integer not null check (party_size between 1 and 50),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'requested'
    check (status in ('requested', 'confirmed', 'declined', 'cancelled', 'seated', 'no_show')),
  cancelled_by text check (cancelled_by is null or cancelled_by in ('shopper', 'shop')),
  responded_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  stamp_transaction_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index table_bookings_shop_start_idx on public.table_bookings (business_id, starts_at);
create index table_bookings_user_start_idx on public.table_bookings (user_id, starts_at desc);
-- A shopper cannot hold two live requests for the same shop and time.
create unique index table_bookings_one_live
  on public.table_bookings (business_id, user_id, starts_at)
  where status in ('requested', 'confirmed');

-- ---------------------------------------------------------------------
-- Access rules (RLS). Read only; every write goes through a function.

alter table public.table_settings enable row level security;
alter table public.table_bookings enable row level security;

revoke all on public.table_settings from anon, authenticated;
revoke all on public.table_bookings from anon, authenticated;
grant select on public.table_settings to authenticated;
grant select on public.table_bookings to authenticated;

-- Settings: anyone signed in, for live shops (the shop page needs the switch);
-- the shop's owner and active staff, and admins, always.
create policy table_settings_select on public.table_settings for select to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = table_settings.business_id
        and (
          (b.is_active and b.approval_status = 'approved')
          or b.owner_id = (select auth.uid())
          or public.is_active_staff_of(b.id, (select auth.uid()))
        )
    )
    or public.has_role((select auth.uid()), 'admin')
  );

-- Bookings: your own; the shop's owner and active staff; admins.
create policy table_bookings_select on public.table_bookings for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.businesses b
      where b.id = table_bookings.business_id
        and (b.owner_id = (select auth.uid()) or public.is_active_staff_of(b.id, (select auth.uid())))
    )
    or public.has_role((select auth.uid()), 'admin')
  );

-- ---------------------------------------------------------------------
-- Helpers (not callable by the apps)

-- Owner or active staff of the shop.
create or replace function public.table_can_manage(_business_id uuid, _user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _user is not null and exists (
    select 1 from public.businesses b
    where b.id = _business_id
      and (b.owner_id = _user or public.is_active_staff_of(b.id, _user))
  )
$$;

-- Bookable slot start times for one shop on one London date: every
-- slot_minutes from opening time, the last one starting a slot before closing.
-- No opening hours, a closed day or hours that cannot be read give no slots.
create or replace function public.table_open_slots(_business_id uuid, _local_date date)
returns table (slot_time time, starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _hours jsonb;
  _day jsonb;
  _step integer;
  _open integer;
  _close integer;
  _m integer;
begin
  select b.opening_hours, coalesce(s.slot_minutes, 30) into _hours, _step
    from public.businesses b
    left join public.table_settings s on s.business_id = b.id
    where b.id = _business_id;
  if _hours is null or _hours = '{}'::jsonb or _local_date is null then return; end if;
  _day := _hours -> (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from _local_date)::integer + 1];
  if _day is null or coalesce((_day ->> 'closed')::boolean, false) then return; end if;
  begin
    _open := split_part(_day ->> 'open', ':', 1)::integer * 60 + coalesce(nullif(split_part(_day ->> 'open', ':', 2), '')::integer, 0);
    _close := split_part(_day ->> 'close', ':', 1)::integer * 60 + coalesce(nullif(split_part(_day ->> 'close', ':', 2), '')::integer, 0);
  exception when others then
    return;
  end;
  _m := _open;
  while _m + _step <= _close loop
    slot_time := make_time(_m / 60, _m % 60, 0);
    starts_at := (_local_date + slot_time) at time zone 'Europe/London';
    return next;
    _m := _m + _step;
  end loop;
end;
$$;

create or replace function public.table_time_text(_at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(_at at time zone 'Europe/London', 'FMDy FMDD Mon') || ' at '
      || lower(to_char(_at at time zone 'Europe/London', 'FMHH12:MIAM'))
$$;

-- Records the notification and asks send-user-push to deliver it. Any failure
-- here never blocks the booking itself.
create or replace function public.table_booking_push(_user uuid, _business_id uuid, _booking_id uuid, _title text, _body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _secret text;
  _id uuid;
begin
  if _user is null then return; end if;
  begin
    insert into public.notifications (user_id, business_id, kind, title, body, link)
    values (_user, _business_id, 'system', _title, _body, 'table_booking:' || _booking_id)
    returning id into _id;
    select decrypted_secret into _secret from vault.decrypted_secrets where name = 'SHOP_REQUEST_NOTIFY_SECRET' limit 1;
    if _secret is not null then
      perform net.http_post(
        url := 'https://tgukdabfvvoywawmzbdo.supabase.co/functions/v1/send-user-push',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-shop-request-secret', _secret),
        body := jsonb_build_object('booking_notification_id', _id),
        timeout_milliseconds := 30000
      );
    end if;
  exception when others then
    raise warning 'Table booking push unavailable';
  end;
end;
$$;

-- ---------------------------------------------------------------------
-- Owner: switch and rules

create or replace function public.set_table_settings(
  _business_id uuid,
  _enabled boolean,
  _slot_minutes integer,
  _covers_per_slot integer,
  _max_party_size integer,
  _booking_window_days integer,
  _cancel_cutoff_hours integer
)
returns public.table_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row public.table_settings;
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b where b.id = _business_id and b.owner_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if _enabled is null or _slot_minutes is null or _covers_per_slot is null or _max_party_size is null
     or _booking_window_days is null or _cancel_cutoff_hours is null then
    raise exception 'invalid_arguments';
  end if;
  insert into public.table_settings as t (business_id, enabled, slot_minutes, covers_per_slot, max_party_size, booking_window_days, cancel_cutoff_hours, updated_at)
  values (_business_id, _enabled, _slot_minutes, _covers_per_slot, _max_party_size, _booking_window_days, _cancel_cutoff_hours, now())
  on conflict (business_id) do update set
    enabled = excluded.enabled, slot_minutes = excluded.slot_minutes, covers_per_slot = excluded.covers_per_slot,
    max_party_size = excluded.max_party_size, booking_window_days = excluded.booking_window_days,
    cancel_cutoff_hours = excluded.cancel_cutoff_hours, updated_at = now()
  returning t.* into _row;
  return _row;
end;
$$;

-- ---------------------------------------------------------------------
-- Shopper: the slots for one day, with seats left. Empty when bookings are off,
-- the day is outside the window, or the shop is closed that day.

create or replace function public.table_slots(_business_id uuid, _local_date date)
returns table (slot_time time, starts_at timestamptz, covers_left integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _s public.table_settings;
  _today date := (now() at time zone 'Europe/London')::date;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select t.* into _s from public.table_settings t
    join public.businesses b on b.id = t.business_id and b.is_active and b.approval_status = 'approved'
    where t.business_id = _business_id and t.enabled;
  if not found or _local_date < _today or _local_date > _today + _s.booking_window_days then return; end if;
  return query
    select o.slot_time, o.starts_at,
           greatest(_s.covers_per_slot - coalesce((
             select sum(k.party_size)::integer from public.table_bookings k
             where k.business_id = _business_id and k.starts_at = o.starts_at
               and k.status in ('requested', 'confirmed')), 0), 0)
    from public.table_open_slots(_business_id, _local_date) o
    where o.starts_at > now()
    order by o.starts_at;
end;
$$;

-- Shopper: ask for a table. The settings row is locked first, so two requests
-- for the last seats queue up and the second is told the slot is full.

create or replace function public.request_table(
  _business_id uuid,
  _local_date date,
  _local_time time,
  _party_size integer,
  _note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _s public.table_settings;
  _shop public.businesses;
  _today date := (now() at time zone 'Europe/London')::date;
  _start timestamptz;
  _taken integer;
  _id uuid;
  _name text;
  _note_clean text := nullif(btrim(coalesce(_note, '')), '');
begin
  if _caller is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if _local_date is null or _local_time is null or _party_size is null then raise exception 'invalid_arguments'; end if;
  if _note_clean is not null and char_length(_note_clean) > 300 then raise exception 'note_too_long'; end if;

  select b.* into _shop from public.businesses b
    where b.id = _business_id and b.is_active and b.approval_status = 'approved';
  if not found then raise exception 'shop_not_found'; end if;
  select t.* into _s from public.table_settings t where t.business_id = _business_id for update;
  if not found or not _s.enabled then raise exception 'bookings_off'; end if;

  if _party_size < 1 or _party_size > _s.max_party_size then
    raise exception 'party_too_big' using detail = _s.max_party_size::text;
  end if;
  if _local_date < _today or _local_date > _today + _s.booking_window_days then
    raise exception 'outside_window' using detail = _s.booking_window_days::text;
  end if;

  select o.starts_at into _start from public.table_open_slots(_business_id, _local_date) o
    where o.slot_time = _local_time;
  if not found then raise exception 'shop_closed'; end if;
  if _start <= now() then raise exception 'slot_in_past'; end if;

  if exists (
    select 1 from public.table_bookings k
    where k.business_id = _business_id and k.user_id = _caller and k.starts_at = _start
      and k.status in ('requested', 'confirmed')
  ) then
    raise exception 'already_requested';
  end if;
  if (select count(*) from public.table_bookings k
        where k.business_id = _business_id and k.user_id = _caller
          and k.status in ('requested', 'confirmed') and k.starts_at > now()) >= 3 then
    raise exception 'too_many_requests';
  end if;

  select coalesce(sum(k.party_size), 0)::integer into _taken from public.table_bookings k
    where k.business_id = _business_id and k.starts_at = _start and k.status in ('requested', 'confirmed');
  if _taken + _party_size > _s.covers_per_slot then raise exception 'slot_full'; end if;

  insert into public.table_bookings (business_id, user_id, starts_at, party_size, note)
  values (_business_id, _caller, _start, _party_size, _note_clean)
  returning id into _id;

  select coalesce(nullif(btrim(p.first_name), ''), 'A customer') into _name from public.profiles p where p.id = _caller;
  perform public.table_booking_push(
    _shop.owner_id, _business_id, _id, 'New table request',
    coalesce(_name, 'A customer') || ' asked for a table for ' || _party_size || ', ' || public.table_time_text(_start) || '. Tap to accept or decline.'
  );
  return jsonb_build_object('booking_id', _id, 'starts_at', _start);
end;
$$;

-- Shopper: my bookings from yesterday on (newest last), with the shop's name.

create or replace function public.my_table_bookings()
returns table (
  id uuid, business_id uuid, business_name text, starts_at timestamptz, party_size integer, note text,
  status text, cancel_cutoff_hours integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  return query
    select k.id, k.business_id, b.name, k.starts_at, k.party_size, k.note, k.status,
           coalesce(s.cancel_cutoff_hours, 2)
    from public.table_bookings k
    join public.businesses b on b.id = k.business_id
    left join public.table_settings s on s.business_id = k.business_id
    where k.user_id = auth.uid() and k.starts_at > now() - interval '1 day'
    order by k.starts_at
    limit 50;
end;
$$;

-- Shopper (before the cut-off for a confirmed table, any time before the start
-- for a request) or the shop (any time before it is settled).

create or replace function public.cancel_table_booking(_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _b public.table_bookings;
  _cutoff integer;
  _shop_side boolean;
  _owner uuid;
  _shop_name text;
begin
  if _caller is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select k.* into _b from public.table_bookings k where k.id = _booking_id;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  _shop_side := public.table_can_manage(_b.business_id, _caller);
  if _b.user_id <> _caller and not _shop_side then raise exception 'not_allowed' using errcode = '42501'; end if;

  perform 1 from public.table_settings t where t.business_id = _b.business_id for update;
  select k.* into _b from public.table_bookings k where k.id = _booking_id for update;
  if _b.status = 'cancelled' then return jsonb_build_object('status', 'cancelled'); end if;
  if _b.status not in ('requested', 'confirmed') then raise exception 'too_late'; end if;

  select coalesce(t.cancel_cutoff_hours, 2) into _cutoff from public.table_settings t where t.business_id = _b.business_id;
  _cutoff := coalesce(_cutoff, 2);
  select b.owner_id, b.name into _owner, _shop_name from public.businesses b where b.id = _b.business_id;

  -- The shopper's own booking (also when the shopper is staff there) follows the shopper's rules.
  if _b.user_id = _caller then
    if _b.starts_at <= now()
       or (_b.status = 'confirmed' and _b.starts_at - make_interval(hours => _cutoff) <= now()) then
      raise exception 'too_late' using detail = _cutoff::text;
    end if;
    update public.table_bookings set status = 'cancelled', cancelled_by = 'shopper', updated_at = now() where id = _booking_id;
    if _b.status = 'confirmed' then
      perform public.table_booking_push(_owner, _b.business_id, _b.id, 'Table cancelled',
        'A table for ' || _b.party_size || ' on ' || public.table_time_text(_b.starts_at) || ' was cancelled by the customer.');
    end if;
  else
    update public.table_bookings set status = 'cancelled', cancelled_by = 'shop', responded_by = _caller, responded_at = now(), updated_at = now()
      where id = _booking_id;
    perform public.table_booking_push(_b.user_id, _b.business_id, _b.id, 'Table cancelled',
      _shop_name || ' cancelled your table for ' || _b.party_size || ' on ' || public.table_time_text(_b.starts_at) || '.');
  end if;
  return jsonb_build_object('status', 'cancelled');
end;
$$;

-- ---------------------------------------------------------------------
-- Owner and active staff: the list, with the shopper's first name.

create or replace function public.shop_table_bookings(_business_id uuid, _include_past boolean default false)
returns table (
  id uuid, user_id uuid, first_name text, starts_at timestamptz, party_size integer, note text,
  status text, created_at timestamptz, stamp_awarded boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.table_can_manage(_business_id, auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select k.id, k.user_id, coalesce(nullif(btrim(p.first_name), ''), 'Customer'), k.starts_at, k.party_size, k.note,
           k.status, k.created_at, k.stamp_transaction_id is not null
    from public.table_bookings k
    left join public.profiles p on p.id = k.user_id
    where k.business_id = _business_id
      and (case when _include_past
                then k.starts_at < now() - interval '3 hours'
                else k.starts_at >= ((now() at time zone 'Europe/London')::date::timestamp at time zone 'Europe/London') end)
    order by case when _include_past then null else k.starts_at end asc, k.starts_at desc
    limit 200;
end;
$$;

-- Accept or decline a request.

create or replace function public.respond_to_booking(_booking_id uuid, _accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _b public.table_bookings;
  _shop_name text;
begin
  if _accept is null then raise exception 'invalid_arguments'; end if;
  select k.* into _b from public.table_bookings k where k.id = _booking_id;
  if not found or not public.table_can_manage(_b.business_id, _caller) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select k.* into _b from public.table_bookings k where k.id = _booking_id for update;
  if _b.status = 'confirmed' and _accept then return jsonb_build_object('status', 'confirmed'); end if;
  if _b.status = 'declined' and not _accept then return jsonb_build_object('status', 'declined'); end if;
  if _b.status <> 'requested' then raise exception 'already_answered' using detail = _b.status; end if;
  if _accept and _b.starts_at <= now() then raise exception 'slot_in_past'; end if;

  update public.table_bookings
    set status = case when _accept then 'confirmed' else 'declined' end,
        responded_by = _caller, responded_at = now(), updated_at = now()
    where id = _booking_id;

  select b.name into _shop_name from public.businesses b where b.id = _b.business_id;
  if _accept then
    perform public.table_booking_push(_b.user_id, _b.business_id, _b.id, 'Table confirmed',
      _shop_name || ' confirmed your table for ' || _b.party_size || ', ' || public.table_time_text(_b.starts_at) || '. See you then!');
  else
    perform public.table_booking_push(_b.user_id, _b.business_id, _b.id, 'Table not available',
      _shop_name || ' can''t take your table for ' || _b.party_size || ' on ' || public.table_time_text(_b.starts_at) || '. Try another time.');
  end if;
  return jsonb_build_object('status', case when _accept then 'confirmed' else 'declined' end);
end;
$$;

-- Seated gives the shop's normal stamp by the same path as a scan (and as
-- class attendance): one insert into transactions (type 'stamp'), which runs
-- handle_stamp_transaction and every other guard exactly as a scan does. The
-- booking id is the client_ref, so it can never be stamped twice. Spend shops
-- (pounds, tiers, points) record the visit but add no stamp: there is no amount
-- yet; the till or a normal scan records the spend. Shoppers who have not
-- joined the shop get no stamp.

create or replace function public.mark_seated(_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _b public.table_bookings;
  _biz public.businesses;
  _tx uuid;
  _awarded boolean := false;
  _reason text;
begin
  select k.* into _b from public.table_bookings k where k.id = _booking_id;
  if not found or not public.table_can_manage(_b.business_id, _caller) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select k.* into _b from public.table_bookings k where k.id = _booking_id for update;
  if _b.status = 'seated' then
    return jsonb_build_object('status', 'seated', 'stamp_awarded', _b.stamp_transaction_id is not null, 'reason', null);
  end if;
  if _b.status <> 'confirmed' then raise exception 'not_confirmed' using detail = _b.status; end if;
  if _b.starts_at > now() + interval '2 hours' then raise exception 'too_early'; end if;

  select b.* into _biz from public.businesses b where b.id = _b.business_id;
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
      _reason := 'stamp_failed';
      _tx := null;
    end;
  end if;

  update public.table_bookings
    set status = 'seated', stamp_transaction_id = _tx, updated_at = now()
    where id = _booking_id;
  return jsonb_build_object('status', 'seated', 'stamp_awarded', _awarded, 'reason', _reason);
end;
$$;

create or replace function public.mark_no_show(_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _b public.table_bookings;
begin
  select k.* into _b from public.table_bookings k where k.id = _booking_id;
  if not found or not public.table_can_manage(_b.business_id, _caller) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select k.* into _b from public.table_bookings k where k.id = _booking_id for update;
  if _b.status = 'no_show' then return jsonb_build_object('status', 'no_show'); end if;
  if _b.status <> 'confirmed' then raise exception 'not_confirmed' using detail = _b.status; end if;
  if _b.starts_at > now() then raise exception 'too_early'; end if;
  update public.table_bookings set status = 'no_show', updated_at = now() where id = _booking_id;
  return jsonb_build_object('status', 'no_show');
end;
$$;

-- ---------------------------------------------------------------------
-- Who may run what.

revoke execute on function
  public.table_can_manage(uuid, uuid),
  public.table_open_slots(uuid, date),
  public.table_time_text(timestamptz),
  public.table_booking_push(uuid, uuid, uuid, text, text),
  public.set_table_settings(uuid, boolean, integer, integer, integer, integer, integer),
  public.table_slots(uuid, date),
  public.request_table(uuid, date, time, integer, text),
  public.my_table_bookings(),
  public.cancel_table_booking(uuid),
  public.shop_table_bookings(uuid, boolean),
  public.respond_to_booking(uuid, boolean),
  public.mark_seated(uuid),
  public.mark_no_show(uuid)
from public, anon, authenticated;

grant execute on function
  public.set_table_settings(uuid, boolean, integer, integer, integer, integer, integer),
  public.table_slots(uuid, date),
  public.request_table(uuid, date, time, integer, text),
  public.my_table_bookings(),
  public.cancel_table_booking(uuid),
  public.shop_table_bookings(uuid, boolean),
  public.respond_to_booking(uuid, boolean),
  public.mark_seated(uuid),
  public.mark_no_show(uuid)
to authenticated;
