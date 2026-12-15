-- Website booking API (guests book a table from a shop's own website).
-- NOT applied yet (needs the owner's yes).
--
-- Additive only. Nothing the apps call today changes signature or meaning:
--   * table_bookings.user_id may now be empty for a website guest; guest name,
--     email and phone are stored beside it. Every old row keeps its user_id.
--   * booking_api_keys: one row per key a shop owner creates. Only a hash of
--     the key is stored; the key itself is shown once, when it is made.
--   * api_* functions are for the booking-api edge function only (service
--     role). Apps and browsers cannot run them.
--   * shop_table_bookings is replaced with the SAME columns and types so the
--     Business app shows a guest's name, and the guest's email and phone at the
--     front of the note.
--   * A trigger emails the guest (through booking-api) when the shop confirms,
--     declines or cancels a website booking. Same Vault secret as the push path
--     (SHOP_REQUEST_NOTIFY_SECRET).
-- Deploy booking-api BEFORE applying this migration, or guest emails are
-- skipped (nothing else breaks).

-- ---------------------------------------------------------------------
-- Guest bookings

alter table public.table_bookings alter column user_id drop not null;
alter table public.table_bookings
  add column guest_name text check (guest_name is null or char_length(guest_name) between 1 and 80),
  add column guest_email text check (guest_email is null or char_length(guest_email) between 3 and 254),
  add column guest_phone text check (guest_phone is null or char_length(guest_phone) between 5 and 30),
  add column source text not null default 'app' check (source in ('app', 'api')),
  add column guest_token_hash text;
alter table public.table_bookings
  add constraint table_bookings_who check (
    user_id is not null or (guest_name is not null and guest_email is not null and guest_token_hash is not null)
  );
create unique index table_bookings_one_live_guest
  on public.table_bookings (business_id, lower(guest_email), starts_at)
  where user_id is null and status in ('requested', 'confirmed');
create index table_bookings_api_recent_idx
  on public.table_bookings (business_id, created_at) where source = 'api';

-- ---------------------------------------------------------------------
-- API keys

create table public.booking_api_keys (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  label text not null default 'Website' check (char_length(label) between 1 and 60),
  key_prefix text not null,
  key_hash text not null unique,
  allowed_origins text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index booking_api_keys_shop_idx on public.booking_api_keys (business_id);

alter table public.booking_api_keys enable row level security;
revoke all on public.booking_api_keys from anon, authenticated;
-- No policies and no grants: owners reach their keys only through the functions below.

-- Owner: make a key. Returns the key once; only its hash is kept.
create or replace function public.create_booking_api_key(_business_id uuid, _label text, _allowed_origins text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _key text := 'llb_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  _id uuid;
  _origins text[] := '{}';
  _o text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b where b.id = _business_id and b.owner_id = auth.uid()
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if (select count(*) from public.booking_api_keys k where k.business_id = _business_id and k.revoked_at is null) >= 5 then
    raise exception 'too_many_keys';
  end if;
  foreach _o in array coalesce(_allowed_origins, '{}') loop
    _o := lower(btrim(_o));
    if _o = '' then continue; end if;
    if _o !~ '^https?://[a-z0-9.-]+(:[0-9]{1,5})?$' then raise exception 'invalid_origin'; end if;
    _origins := _origins || _o;
  end loop;
  insert into public.booking_api_keys (business_id, label, key_prefix, key_hash, allowed_origins)
  values (_business_id, coalesce(nullif(btrim(_label), ''), 'Website'), left(_key, 8),
          encode(sha256(convert_to(_key, 'utf8')), 'hex'), _origins)
  returning id into _id;
  return jsonb_build_object('id', _id, 'key', _key);
end;
$$;

create or replace function public.list_booking_api_keys(_business_id uuid)
returns table (id uuid, label text, key_prefix text, allowed_origins text[], created_at timestamptz, last_used_at timestamptz, revoked_at timestamptz)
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
    select k.id, k.label, k.key_prefix, k.allowed_origins, k.created_at, k.last_used_at, k.revoked_at
    from public.booking_api_keys k
    where k.business_id = _business_id
    order by k.created_at desc
    limit 20;
end;
$$;

create or replace function public.revoke_booking_api_key(_key_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.booking_api_keys k set revoked_at = now()
  where k.id = _key_id and k.revoked_at is null
    and exists (select 1 from public.businesses b where b.id = k.business_id and b.owner_id = auth.uid());
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Functions for the booking-api edge function (service role only)

-- Resolve a key hash to its shop. Also stamps last_used_at (at most once a minute).
create or replace function public.api_booking_key(_key_hash text)
returns table (key_id uuid, business_id uuid, allowed_origins text[], shop_name text, enabled boolean,
               max_party_size integer, booking_window_days integer, slot_minutes integer, cancel_cutoff_hours integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.booking_api_keys k set last_used_at = now()
    where k.key_hash = _key_hash and k.revoked_at is null
      and (k.last_used_at is null or k.last_used_at < now() - interval '1 minute');
  return query
    select k.id, k.business_id, k.allowed_origins, b.name, coalesce(s.enabled, false),
           coalesce(s.max_party_size, 6), coalesce(s.booking_window_days, 30), coalesce(s.slot_minutes, 30),
           coalesce(s.cancel_cutoff_hours, 2)
    from public.booking_api_keys k
    join public.businesses b on b.id = k.business_id and b.is_active and b.approval_status = 'approved'
    left join public.table_settings s on s.business_id = k.business_id
    where k.key_hash = _key_hash and k.revoked_at is null;
end;
$$;

create or replace function public.api_table_slots(_business_id uuid, _local_date date)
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
  select t.* into _s from public.table_settings t
    join public.businesses b on b.id = t.business_id and b.is_active and b.approval_status = 'approved'
    where t.business_id = _business_id and t.enabled;
  if not found or _local_date is null or _local_date < _today or _local_date > _today + _s.booking_window_days then return; end if;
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

-- A guest asks for a table. Same rules and the same settings-row lock as
-- request_table, so app and website requests share the seats.
create or replace function public.api_request_table(
  _business_id uuid,
  _local_date date,
  _local_time time,
  _party_size integer,
  _name text,
  _email text,
  _phone text,
  _note text,
  _token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _s public.table_settings;
  _shop public.businesses;
  _today date := (now() at time zone 'Europe/London')::date;
  _start timestamptz;
  _taken integer;
  _id uuid;
  _name_clean text := nullif(btrim(coalesce(_name, '')), '');
  _email_clean text := lower(nullif(btrim(coalesce(_email, '')), ''));
  _phone_clean text := nullif(btrim(coalesce(_phone, '')), '');
  _note_clean text := nullif(btrim(coalesce(_note, '')), '');
begin
  if _local_date is null or _local_time is null or _party_size is null or _token_hash is null then raise exception 'invalid_arguments'; end if;
  if _name_clean is null or char_length(_name_clean) > 80 then raise exception 'invalid_name'; end if;
  if _email_clean is null or char_length(_email_clean) > 254
     or _email_clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if _phone_clean is not null and (char_length(_phone_clean) not between 5 and 30 or _phone_clean !~ '^[0-9+() .-]+$') then
    raise exception 'invalid_phone';
  end if;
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
  select o.starts_at into _start from public.table_open_slots(_business_id, _local_date) o where o.slot_time = _local_time;
  if not found then raise exception 'shop_closed'; end if;
  if _start <= now() then raise exception 'slot_in_past'; end if;

  -- Abuse limits: 60 website requests an hour per shop; 3 live requests per email per shop.
  if (select count(*) from public.table_bookings k
        where k.business_id = _business_id and k.source = 'api' and k.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'rate_limited';
  end if;
  if exists (
    select 1 from public.table_bookings k
    where k.business_id = _business_id and k.user_id is null and lower(k.guest_email) = _email_clean
      and k.starts_at = _start and k.status in ('requested', 'confirmed')
  ) then
    raise exception 'already_requested';
  end if;
  if (select count(*) from public.table_bookings k
        where k.business_id = _business_id and k.user_id is null and lower(k.guest_email) = _email_clean
          and k.status in ('requested', 'confirmed') and k.starts_at > now()) >= 3 then
    raise exception 'too_many_requests';
  end if;

  select coalesce(sum(k.party_size), 0)::integer into _taken from public.table_bookings k
    where k.business_id = _business_id and k.starts_at = _start and k.status in ('requested', 'confirmed');
  if _taken + _party_size > _s.covers_per_slot then raise exception 'slot_full'; end if;

  insert into public.table_bookings (business_id, user_id, starts_at, party_size, note,
                                     guest_name, guest_email, guest_phone, source, guest_token_hash)
  values (_business_id, null, _start, _party_size, _note_clean,
          _name_clean, _email_clean, _phone_clean, 'api', _token_hash)
  returning id into _id;

  perform public.table_booking_push(
    _shop.owner_id, _business_id, _id, 'New table request',
    _name_clean || ' asked for a table for ' || _party_size || ' from your website, ' || public.table_time_text(_start) || '. Tap to accept or decline.'
  );
  return jsonb_build_object('booking_id', _id, 'starts_at', _start, 'status', 'requested');
end;
$$;

-- A guest's own booking, found by id and the token they were given.
create or replace function public.api_get_booking(_business_id uuid, _booking_id uuid, _token_hash text)
returns table (id uuid, starts_at timestamptz, party_size integer, status text, shop_name text, cancel_cutoff_hours integer)
language sql
stable
security definer
set search_path = ''
as $$
  select k.id, k.starts_at, k.party_size, k.status, b.name, coalesce(s.cancel_cutoff_hours, 2)
  from public.table_bookings k
  join public.businesses b on b.id = k.business_id
  left join public.table_settings s on s.business_id = k.business_id
  where k.id = _booking_id and k.business_id = _business_id and k.user_id is null
    and k.guest_token_hash = _token_hash
$$;

create or replace function public.api_cancel_table_booking(_business_id uuid, _booking_id uuid, _token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _b public.table_bookings;
  _cutoff integer;
  _owner uuid;
begin
  select k.* into _b from public.table_bookings k
    where k.id = _booking_id and k.business_id = _business_id and k.user_id is null and k.guest_token_hash = _token_hash;
  if not found then raise exception 'not_found'; end if;

  perform 1 from public.table_settings t where t.business_id = _b.business_id for update;
  select k.* into _b from public.table_bookings k where k.id = _booking_id for update;
  if _b.status = 'cancelled' then return jsonb_build_object('status', 'cancelled'); end if;
  if _b.status not in ('requested', 'confirmed') then raise exception 'too_late'; end if;

  select coalesce(t.cancel_cutoff_hours, 2) into _cutoff from public.table_settings t where t.business_id = _b.business_id;
  _cutoff := coalesce(_cutoff, 2);
  if _b.starts_at <= now()
     or (_b.status = 'confirmed' and _b.starts_at - make_interval(hours => _cutoff) <= now()) then
    raise exception 'too_late' using detail = _cutoff::text;
  end if;

  update public.table_bookings set status = 'cancelled', cancelled_by = 'shopper', updated_at = now() where id = _booking_id;
  if _b.status = 'confirmed' then
    select b.owner_id into _owner from public.businesses b where b.id = _b.business_id;
    perform public.table_booking_push(_owner, _b.business_id, _b.id, 'Table cancelled',
      'A table for ' || _b.party_size || ' on ' || public.table_time_text(_b.starts_at) || ' was cancelled by the customer.');
  end if;
  return jsonb_build_object('status', 'cancelled');
end;
$$;

-- ---------------------------------------------------------------------
-- Tell the guest by email when the shop answers or cancels (website bookings only).
-- Never blocks the update: any failure is swallowed.

create or replace function public.table_booking_guest_email_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _secret text;
begin
  if new.user_id is not null or new.status = old.status then return new; end if;
  if new.status not in ('confirmed', 'declined', 'cancelled') then return new; end if;
  -- A guest cancelling their own booking already knows; only tell them about shop actions.
  if new.status = 'cancelled' and new.cancelled_by is distinct from 'shop' then return new; end if;
  begin
    select decrypted_secret into _secret from vault.decrypted_secrets where name = 'SHOP_REQUEST_NOTIFY_SECRET' limit 1;
    if _secret is not null then
      perform net.http_post(
        url := 'https://tgukdabfvvoywawmzbdo.supabase.co/functions/v1/booking-api/internal/notify',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-shop-request-secret', _secret),
        body := jsonb_build_object('booking_id', new.id, 'event', new.status),
        timeout_milliseconds := 30000
      );
    end if;
  exception when others then
    raise warning 'Guest booking email unavailable';
  end;
  return new;
end;
$$;

create trigger table_bookings_guest_email
  after update of status on public.table_bookings
  for each row execute function public.table_booking_guest_email_trigger();

-- Details the edge function needs to write the guest's email.
create or replace function public.api_booking_email_details(_booking_id uuid)
returns table (guest_name text, guest_email text, starts_at timestamptz, party_size integer, status text, shop_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select k.guest_name, k.guest_email, k.starts_at, k.party_size, k.status, b.name
  from public.table_bookings k join public.businesses b on b.id = k.business_id
  where k.id = _booking_id and k.user_id is null
$$;

-- ---------------------------------------------------------------------
-- The shop's list shows guests too. Same columns and types as before.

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
    select k.id, k.user_id,
           coalesce(nullif(btrim(p.first_name), ''), nullif(btrim(k.guest_name), ''), 'Customer'),
           k.starts_at, k.party_size,
           case when k.user_id is null
                then 'Website booking: ' || k.guest_email || coalesce(' · ' || k.guest_phone, '')
                     || coalesce('. ' || k.note, '')
                else k.note end,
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

-- ---------------------------------------------------------------------
-- Who may run what.

revoke execute on function
  public.create_booking_api_key(uuid, text, text[]),
  public.list_booking_api_keys(uuid),
  public.revoke_booking_api_key(uuid),
  public.api_booking_key(text),
  public.api_table_slots(uuid, date),
  public.api_request_table(uuid, date, time, integer, text, text, text, text, text),
  public.api_get_booking(uuid, uuid, text),
  public.api_cancel_table_booking(uuid, uuid, text),
  public.api_booking_email_details(uuid),
  public.table_booking_guest_email_trigger()
from public, anon, authenticated;

grant execute on function
  public.create_booking_api_key(uuid, text, text[]),
  public.list_booking_api_keys(uuid),
  public.revoke_booking_api_key(uuid)
to authenticated;

grant execute on function
  public.api_booking_key(text),
  public.api_table_slots(uuid, date),
  public.api_request_table(uuid, date, time, integer, text, text, text, text, text),
  public.api_get_booking(uuid, uuid, text),
  public.api_cancel_table_booking(uuid, uuid, text),
  public.api_booking_email_details(uuid)
to service_role;
