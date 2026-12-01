-- Demo Mode: a switch in /access for live demos to shops.
--
-- While the switch is on (and not expired):
--   * the demo-auth edge function may create already-confirmed accounts, so
--     sign-up needs no email code. Those accounts get a made-up address at
--     @demo.invalid (never the address typed), are listed in demo_accounts,
--     and nothing is ever emailed to them.
-- At all times, whether the switch is on or off:
--   * a shop created by a demo account is a demo shop (businesses.is_demo):
--     it is approved at once and never goes through business verification;
--   * demo accounts see only demo shops; everyone else (guests, real
--     customers, real owners) never sees demo shops; admins see both;
--   * demo accounts and real shops never meet: no membership, stamp, scan
--     lookup or shop request crosses between demo and real.
-- Switching off only stops new demo sign-ups. Reset (demo-mode-admin edge
-- function) deletes every demo shop and demo account.
-- Nothing here changes a real shop, a real account or a real sign-up.

-- ---------------------------------------------------------------------
-- The switch (single row). Read only through the functions below.
create table if not exists public.demo_mode_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  enabled_at timestamptz,
  expires_at timestamptz,
  enabled_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.demo_mode_settings (id) values (true) on conflict (id) do nothing;
alter table public.demo_mode_settings enable row level security;
revoke all on public.demo_mode_settings from anon, authenticated;

-- Accounts made by demo-auth. Only the service role writes here.
create table if not exists public.demo_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kind text not null check (kind in ('owner', 'shopper')),
  created_at timestamptz not null default now()
);
alter table public.demo_accounts enable row level security;
revoke all on public.demo_accounts from anon, authenticated;

-- Rate limiting for demo-auth. Stores a keyed hash of the caller's IP, never the IP.
create table if not exists public.demo_auth_events (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  kind text not null check (kind in ('signup', 'signin')),
  created_at timestamptz not null default now()
);
create index if not exists demo_auth_events_ip_idx on public.demo_auth_events (ip_hash, kind, created_at);
alter table public.demo_auth_events enable row level security;
revoke all on public.demo_auth_events from anon, authenticated;

-- Existing rows get false: every current shop stays a real shop.
alter table public.businesses add column if not exists is_demo boolean not null default false;
create index if not exists businesses_demo_idx on public.businesses (id) where is_demo;

-- ---------------------------------------------------------------------
-- Reading the switch. Anything unexpected reads as "off".
create or replace function public.demo_mode_active()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select s.enabled and s.expires_at is not null and s.expires_at > now()
                   from public.demo_mode_settings s where s.id), false)
$$;
revoke all on function public.demo_mode_active() from public, anon, authenticated;
grant execute on function public.demo_mode_active() to service_role;

create or replace function public.is_demo_account(_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _user_id is not null and exists (select 1 from public.demo_accounts where user_id = _user_id)
$$;
revoke all on function public.is_demo_account(uuid) from public, anon, authenticated;
grant execute on function public.is_demo_account(uuid) to service_role;

-- What the caller may see: 'all' (admin), 'demo' (demo account) or 'real'.
create or replace function public.demo_viewer_scope()
returns text language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then 'real'
    when public.has_role(auth.uid(), 'admin') then 'all'
    when exists (select 1 from public.demo_accounts where user_id = auth.uid()) then 'demo'
    else 'real'
  end
$$;
revoke all on function public.demo_viewer_scope() from public;
grant execute on function public.demo_viewer_scope() to anon, authenticated, service_role;

-- For the apps: is the switch on, until when, and is the signed-in person a demo account.
create or replace function public.demo_mode_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'active', public.demo_mode_active(),
    'expires_at', case when public.demo_mode_active() then (select expires_at from public.demo_mode_settings where id) end,
    'demo_account', public.is_demo_account(auth.uid())
  )
$$;
revoke all on function public.demo_mode_status() from public;
grant execute on function public.demo_mode_status() to anon, authenticated;

-- ---------------------------------------------------------------------
-- Admin: status and the one-click switch.
create or replace function public.admin_demo_mode_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.demo_mode_settings;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'admin only' using errcode = '42501';
  end if;
  select * into s from public.demo_mode_settings where id;
  return jsonb_build_object(
    'enabled', coalesce(s.enabled, false),
    'active', public.demo_mode_active(),
    'enabled_at', s.enabled_at,
    'expires_at', s.expires_at,
    'enabled_by', (select email from auth.users where id = s.enabled_by),
    'demo_accounts', (select count(*) from public.demo_accounts),
    'demo_owners', (select count(*) from public.demo_accounts where kind = 'owner'),
    'demo_shoppers', (select count(*) from public.demo_accounts where kind = 'shopper'),
    'demo_shops', (select count(*) from public.businesses where is_demo)
  );
end;
$$;
revoke all on function public.admin_demo_mode_status() from public, anon;
grant execute on function public.admin_demo_mode_status() to authenticated;

create or replace function public.admin_set_demo_mode(_enabled boolean, _hours integer default 4)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _h integer := least(greatest(coalesce(_hours, 4), 1), 12);
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if _enabled then
    update public.demo_mode_settings
      set enabled = true, enabled_at = now(), expires_at = now() + make_interval(hours => _h),
          enabled_by = auth.uid(), updated_at = now()
      where id;
  else
    update public.demo_mode_settings
      set enabled = false, expires_at = null, updated_at = now()
      where id;
  end if;
  insert into public.platform_audit_log (actor_id, action, target_type, target_id, detail)
  values (auth.uid(), case when _enabled then 'demo_mode_on' else 'demo_mode_off' end, 'platform', null,
          case when _enabled then jsonb_build_object('hours', _h) else '{}'::jsonb end);
  return public.admin_demo_mode_status();
end;
$$;
revoke all on function public.admin_set_demo_mode(boolean, integer) from public, anon;
grant execute on function public.admin_set_demo_mode(boolean, integer) to authenticated;

-- ---------------------------------------------------------------------
-- Hide shops across the demo line. Restrictive: it narrows every existing
-- select policy and never widens one. Admins see both.
drop policy if exists businesses_demo_scope on public.businesses;
create policy businesses_demo_scope on public.businesses
  as restrictive for select to anon, authenticated
  using (
    (select public.demo_viewer_scope()) = 'all'
    or is_demo = ((select public.demo_viewer_scope()) = 'demo')
  );

-- Demo shops: set from the creator, approved at once, never verified, never
-- linked to a Google place (so no real shop request or email is triggered).
-- Named zz_ so it runs after the other BEFORE triggers on businesses.
create or replace function public.demo_business_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare _service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if tg_op = 'INSERT' then
    if not _service then
      new.is_demo := public.is_demo_account(auth.uid());
    end if;
    if new.is_demo then
      new.approval_status := 'approved';
      new.approved_at := coalesce(new.approved_at, now());
      new.google_place_id := null;
    end if;
    return new;
  end if;

  if not _service then
    new.is_demo := old.is_demo;
  end if;
  if new.is_demo then
    new.google_place_id := null;
    if not _service and new.verification_status is distinct from old.verification_status then
      raise exception 'Demo shops skip business verification.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.demo_business_guard() from public, anon, authenticated;
drop trigger if exists zz_demo_business_guard on public.businesses;
create trigger zz_demo_business_guard before insert or update on public.businesses
  for each row execute function public.demo_business_guard();

-- No verification check is ever recorded for a demo shop.
create or replace function public.demo_verification_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.businesses where id = new.business_id and is_demo) then
    raise exception 'Demo shops skip business verification.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.demo_verification_guard() from public, anon, authenticated;
drop trigger if exists demo_verification_guard on public.business_verification_checks;
create trigger demo_verification_guard before insert on public.business_verification_checks
  for each row execute function public.demo_verification_guard();

-- Demo accounts only join demo shops; real accounts only join real shops.
create or replace function public.demo_pairing_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select is_demo from public.businesses where id = new.business_id), false)
     is distinct from public.is_demo_account(new.user_id) then
    raise exception 'Demo accounts and demo shops only work with each other.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.demo_pairing_guard() from public, anon, authenticated;
drop trigger if exists demo_pairing_guard on public.memberships;
create trigger demo_pairing_guard before insert on public.memberships
  for each row execute function public.demo_pairing_guard();
drop trigger if exists demo_pairing_guard on public.transactions;
create trigger demo_pairing_guard before insert on public.transactions
  for each row execute function public.demo_pairing_guard();

-- Demo accounts do not add to real "bring this shop here" requests.
create or replace function public.demo_shop_request_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_demo_account(new.user_id) then
    raise exception 'Shop requests are not available in a demo account.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.demo_shop_request_guard() from public, anon, authenticated;
drop trigger if exists demo_shop_request_guard on public.shop_requests;
create trigger demo_shop_request_guard before insert on public.shop_requests
  for each row execute function public.demo_shop_request_guard();

-- Scanning a code: a demo shop never sees a real customer's name, and a real
-- shop never finds a demo account. Same as 20260807120746 plus the last line.
create or replace function public.lookup_user_by_stamp_code(_code text)
returns table (id uuid, first_name text, last_name text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.businesses where owner_id = auth.uid())
     and not exists (select 1 from public.staff_members where user_id = auth.uid() and status = 'active')
     and not public.has_role(auth.uid(), 'admin') then
    raise exception 'not authorized to look up customers';
  end if;

  if not public.check_rate_limit('lookup_user_by_stamp_code', 20, 60) then
    raise exception 'too many lookups — try again in a minute';
  end if;

  return query
    select p.id, p.first_name, p.last_name
    from public.profiles p
    where p.stamp_code = _code
      and (public.has_role(auth.uid(), 'admin')
           or public.is_demo_account(p.id) = public.is_demo_account(auth.uid()));
end;
$$;

-- ---------------------------------------------------------------------
-- demo-auth: rate limit. Service role only.
create or replace function public.demo_auth_allow(_ip_hash text, _kind text)
returns boolean language plpgsql security definer set search_path = public as $$
declare _mine integer; _all integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  delete from public.demo_auth_events where created_at < now() - interval '1 day';
  if _kind = 'signup' then
    select count(*) into _mine from public.demo_auth_events
      where ip_hash = _ip_hash and kind = 'signup' and created_at > now() - interval '1 hour';
    select count(*) into _all from public.demo_auth_events
      where kind = 'signup' and created_at > now() - interval '1 hour';
    if _mine >= 10 or _all >= 40 or (select count(*) from public.demo_accounts) >= 300 then
      return false;
    end if;
  elsif _kind = 'signin' then
    select count(*) into _mine from public.demo_auth_events
      where ip_hash = _ip_hash and kind = 'signin' and created_at > now() - interval '10 minutes';
    if _mine >= 30 then return false; end if;
  else
    return false;
  end if;
  insert into public.demo_auth_events (ip_hash, kind) values (_ip_hash, _kind);
  return true;
end;
$$;
revoke all on function public.demo_auth_allow(text, text) from public, anon, authenticated;
grant execute on function public.demo_auth_allow(text, text) to service_role;

-- ---------------------------------------------------------------------
-- Reset: called by the demo-mode-admin edge function (service role) after
-- it has checked the caller is an admin. Each refuses anything not demo.
create or replace function public.demo_purge_shop(_business_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.businesses b
                 join public.demo_accounts d on d.user_id = b.owner_id
                 where b.id = _business_id and b.is_demo) then
    raise exception 'not a demo shop';
  end if;
  -- Same order as delete_owned_business.
  delete from public.notifications where business_id = _business_id;
  delete from public.transactions where business_id = _business_id;
  delete from public.rewards where business_id = _business_id;
  delete from public.memberships where business_id = _business_id;
  delete from public.businesses where id = _business_id and is_demo;
end;
$$;
revoke all on function public.demo_purge_shop(uuid) from public, anon, authenticated;
grant execute on function public.demo_purge_shop(uuid) to service_role;

create or replace function public.demo_purge_account(_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role only' using errcode = '42501';
  end if;
  if not exists (select 1 from public.demo_accounts d join auth.users u on u.id = d.user_id
                 where d.user_id = _user_id and lower(u.email) like '%@demo.invalid') then
    raise exception 'not a demo account';
  end if;
  if exists (select 1 from public.businesses where owner_id = _user_id) then
    raise exception 'demo account still owns a shop';
  end if;
  -- Same tables as delete-my-account.
  delete from public.whatsapp_contacts where user_id = _user_id;
  delete from public.notifications where user_id = _user_id;
  delete from public.transactions where user_id = _user_id;
  delete from public.rewards where user_id = _user_id;
  delete from public.memberships where user_id = _user_id;
  delete from public.winback_email_log where user_id = _user_id;
  delete from public.reviews where user_id = _user_id;
  delete from public.platform_audit_log where actor_id = _user_id;
  update public.profiles set referred_by = null where referred_by = _user_id;
  update public.staff_members set user_id = null where user_id = _user_id;
  delete from public.brand_handoffs where from_owner_id = _user_id or to_owner_id = _user_id;
  delete from public.brand_members where user_id = _user_id;
end;
$$;
revoke all on function public.demo_purge_account(uuid) from public, anon, authenticated;
grant execute on function public.demo_purge_account(uuid) to service_role;
