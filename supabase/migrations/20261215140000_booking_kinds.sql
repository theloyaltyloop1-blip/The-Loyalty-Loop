-- Booking kinds: a shop can offer tables, classes or appointments.
-- NOT applied yet (needs the owner's yes).
--
-- Additive. The same request, accept/decline, seat limit and stamp flow serves
-- all three; only the shop's chosen kind changes the words. Existing shops stay
-- 'table'. Old app versions never read the new column and keep working: they
-- still call the same functions, whose only change is the wording of pushes.
-- A new function, set_booking_kind, sets the kind (owner only), so the old
-- set_table_settings signature stays untouched.

alter table public.table_settings
  add column kind text not null default 'table' check (kind in ('table', 'class', 'appointment'));

create or replace function public.booking_noun(_business_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select t.kind from public.table_settings t where t.business_id = _business_id), 'table')
$$;

create or replace function public.booking_phrase(_business_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case public.booking_noun(_business_id) when 'appointment' then 'an appointment' when 'class' then 'a class' else 'a table' end
$$;

create or replace function public.set_booking_kind(_business_id uuid, _kind text)
returns public.table_settings
language plpgsql security definer set search_path = '' as $$
declare _row public.table_settings;
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b where b.id = _business_id and b.owner_id = auth.uid()
  ) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if _kind is null or _kind not in ('table', 'class', 'appointment') then raise exception 'invalid_arguments'; end if;
  insert into public.table_settings as t (business_id, kind, updated_at) values (_business_id, _kind, now())
  on conflict (business_id) do update set kind = excluded.kind, updated_at = now()
  returning t.* into _row;
  return _row;
end;
$$;

-- Same bodies as 20261215120000_table_bookings.sql; only the push wording
-- now follows the shop's kind.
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
    _shop.owner_id, _business_id, _id, 'New ' || public.booking_noun(_business_id) || ' request',
    coalesce(_name, 'A customer') || ' asked for ' || public.booking_phrase(_business_id) || ' for ' || _party_size || ', ' || public.table_time_text(_start) || '. Tap to accept or decline.'
  );
  return jsonb_build_object('booking_id', _id, 'starts_at', _start);
end;
$$;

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
      perform public.table_booking_push(_owner, _b.business_id, _b.id, initcap(public.booking_noun(_b.business_id)) || ' cancelled',
        (select upper(left(p,1)) || substr(p,2) from (select public.booking_phrase(_b.business_id) as p) q) || ' for ' || _b.party_size || ' on ' || public.table_time_text(_b.starts_at) || ' was cancelled by the customer.');
    end if;
  else
    update public.table_bookings set status = 'cancelled', cancelled_by = 'shop', responded_by = _caller, responded_at = now(), updated_at = now()
      where id = _booking_id;
    perform public.table_booking_push(_b.user_id, _b.business_id, _b.id, initcap(public.booking_noun(_b.business_id)) || ' cancelled',
      _shop_name || ' cancelled your ' || public.booking_noun(_b.business_id) || ' for ' || _b.party_size || ' on ' || public.table_time_text(_b.starts_at) || '.');
  end if;
  return jsonb_build_object('status', 'cancelled');
end;
$$;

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
    perform public.table_booking_push(_b.user_id, _b.business_id, _b.id, initcap(public.booking_noun(_b.business_id)) || ' confirmed',
      _shop_name || ' confirmed your ' || public.booking_noun(_b.business_id) || ' for ' || _b.party_size || ', ' || public.table_time_text(_b.starts_at) || '. See you then!');
  else
    perform public.table_booking_push(_b.user_id, _b.business_id, _b.id, initcap(public.booking_noun(_b.business_id)) || ' not available',
      _shop_name || ' can''t take your ' || public.booking_noun(_b.business_id) || ' for ' || _b.party_size || ' on ' || public.table_time_text(_b.starts_at) || '. Try another time.');
  end if;
  return jsonb_build_object('status', case when _accept then 'confirmed' else 'declined' end);
end;
$$;

revoke execute on function
  public.booking_noun(uuid), public.booking_phrase(uuid), public.set_booking_kind(uuid, text)
from public, anon, authenticated;
grant execute on function public.set_booking_kind(uuid, text) to authenticated;
