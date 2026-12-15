-- Quiet-hour offers. NOT applied yet (needs the owner's yes).
--
-- A shop posts a discount for its quiet hours ("Tue-Thu, 3-5pm, 25% off,
-- 10 places a day"). Any signed-in shopper sees live offers, claims a place for
-- today and gets a code. Staff enter or scan the code at the till: the claim is
-- used and the shopper gets one stamp by the same path as a scan. The shop
-- applies the discount itself; no money moves through the app.
--
-- Additive only: two new tables and new functions. Nothing old is changed, so
-- every app version already on phones behaves exactly as before.
-- Times are London wall time. Days use ISO numbers: 1 = Monday ... 7 = Sunday.

-- ---------------------------------------------------------------------
-- Tables

create table public.shop_offers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 60),
  deal_type text not null check (deal_type in ('percent', 'amount', 'free_item')),
  -- percent: 1-90; amount: pence, 50-10000; free_item: null (item_text says what)
  deal_value integer,
  item_text text check (item_text is null or char_length(btrim(item_text)) between 2 and 60),
  days smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[1,2,3,4,5,6,7]::smallint[]),
  start_time time not null,
  end_time time not null,
  valid_from date not null default ((now() at time zone 'Europe/London')::date),
  valid_until date,
  places_per_day integer not null check (places_per_day between 1 and 200),
  status text not null default 'live' check (status in ('live', 'paused', 'ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shop_offers_times_check check (end_time > start_time),
  constraint shop_offers_dates_check check (valid_until is null or valid_until >= valid_from),
  constraint shop_offers_deal_check check (
    (deal_type = 'percent' and deal_value between 1 and 90)
    or (deal_type = 'amount' and deal_value between 50 and 10000)
    or (deal_type = 'free_item' and item_text is not null)
  )
);

create index shop_offers_business_idx on public.shop_offers (business_id, status);
create index shop_offers_live_idx on public.shop_offers (status) where status = 'live';

create table public.offer_claims (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.shop_offers(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  claim_date date not null,
  code text not null,
  status text not null default 'claimed' check (status in ('claimed', 'used', 'expired', 'cancelled')),
  claimed_at timestamptz not null default now(),
  cancelled_at timestamptz,
  used_at timestamptz,
  used_by uuid references auth.users(id),
  stamp_transaction_id uuid,
  updated_at timestamptz not null default now()
);

create unique index offer_claims_code_key on public.offer_claims (code);
-- One live claim per shopper per offer per day (a cancelled one may be claimed again).
create unique index offer_claims_one_per_day
  on public.offer_claims (offer_id, user_id, claim_date)
  where status <> 'cancelled';
create index offer_claims_offer_day_idx on public.offer_claims (offer_id, claim_date) where status <> 'cancelled';
create index offer_claims_user_idx on public.offer_claims (user_id, claimed_at desc);
create index offer_claims_open_idx on public.offer_claims (claim_date) where status = 'claimed';

-- ---------------------------------------------------------------------
-- Access rules. Read only; every write goes through a function below.

alter table public.shop_offers enable row level security;
alter table public.offer_claims enable row level security;

revoke all on public.shop_offers from anon, authenticated;
revoke all on public.offer_claims from anon, authenticated;
grant select on public.shop_offers to authenticated;
grant select on public.offer_claims to authenticated;

-- Anyone signed in: live offers of live shops. Owner, staff and admins: all of the shop's.
create policy shop_offers_select on public.shop_offers for select to authenticated
  using (
    exists (
      select 1 from public.businesses b
      where b.id = shop_offers.business_id
        and (
          (shop_offers.status = 'live' and b.is_active and b.approval_status = 'approved')
          or b.owner_id = (select auth.uid())
          or public.is_active_staff_of(b.id, (select auth.uid()))
        )
    )
    or public.has_role((select auth.uid()), 'admin')
  );

-- Claims: your own; owner and staff see their shop's; admins all.
create policy offer_claims_select on public.offer_claims for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.businesses b
      where b.id = offer_claims.business_id
        and (b.owner_id = (select auth.uid()) or public.is_active_staff_of(b.id, (select auth.uid())))
    )
    or public.has_role((select auth.uid()), 'admin')
  );

-- ---------------------------------------------------------------------
-- Helpers

create or replace function public.offer_london_now()
returns timestamp
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Europe/London') $$;

-- True when the offer can be claimed today (London date), ignoring places left.
create or replace function public.offer_runs_today(_o public.shop_offers)
returns boolean
language sql
stable
set search_path = ''
as $$
  select _o.status = 'live'
    and (public.offer_london_now())::date >= _o.valid_from
    and (_o.valid_until is null or (public.offer_london_now())::date <= _o.valid_until)
    and extract(isodow from public.offer_london_now())::smallint = any(_o.days)
    and (public.offer_london_now())::time < _o.end_time
$$;

-- "QH" + 5 characters from an alphabet without 0/O/1/I, e.g. "QH7KM4P". The QH
-- prefix lets the till tell an offer code from a customer's stamp code.
create or replace function public.offer_new_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  _alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  _code text;
  _i integer;
begin
  loop
    _code := 'QH';
    for _i in 1..5 loop
      _code := _code || substr(_alphabet, 1 + floor(random() * length(_alphabet))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.offer_claims c where c.code = _code);
  end loop;
  return _code;
end;
$$;

revoke execute on function public.offer_london_now(), public.offer_runs_today(public.shop_offers), public.offer_new_code()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Owner: create or change an offer. _offer_id null = create.

create or replace function public.save_shop_offer(
  _offer_id uuid,
  _business_id uuid,
  _title text,
  _deal_type text,
  _deal_value integer,
  _item_text text,
  _days smallint[],
  _start_time time,
  _end_time time,
  _valid_until date,
  _places_per_day integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _id uuid;
  _days_clean smallint[];
begin
  if _caller is null or not exists (
    select 1 from public.businesses b where b.id = _business_id and b.owner_id = _caller
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct d order by d), '{}') into _days_clean from unnest(_days) d;
  if _valid_until is not null and _valid_until < (public.offer_london_now())::date then
    raise exception 'offer_end_in_past';
  end if;

  if _offer_id is null then
    if (select count(*) from public.shop_offers o where o.business_id = _business_id and o.status <> 'ended') >= 10 then
      raise exception 'too_many_offers';
    end if;
    insert into public.shop_offers (business_id, title, deal_type, deal_value, item_text, days, start_time, end_time, valid_until, places_per_day)
    values (_business_id, btrim(_title), _deal_type,
            case when _deal_type = 'free_item' then null else _deal_value end,
            nullif(btrim(coalesce(_item_text, '')), ''),
            _days_clean, _start_time, _end_time, _valid_until, _places_per_day)
    returning id into _id;
  else
    update public.shop_offers
      set title = btrim(_title), deal_type = _deal_type,
          deal_value = case when _deal_type = 'free_item' then null else _deal_value end,
          item_text = nullif(btrim(coalesce(_item_text, '')), ''),
          days = _days_clean, start_time = _start_time, end_time = _end_time,
          valid_until = _valid_until, places_per_day = _places_per_day, updated_at = now()
      where id = _offer_id and business_id = _business_id and status <> 'ended'
      returning id into _id;
    if _id is null then raise exception 'offer_not_found'; end if;
  end if;
  return _id;
end;
$$;

-- Owner: live / paused / ended. Ending cancels today's unused claims.
create or replace function public.set_shop_offer_status(_offer_id uuid, _status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _o public.shop_offers;
begin
  if _status not in ('live', 'paused', 'ended') then raise exception 'invalid_arguments'; end if;
  select o.* into _o from public.shop_offers o
    join public.businesses b on b.id = o.business_id
    where o.id = _offer_id and b.owner_id = auth.uid()
    for update of o;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  if _o.status = 'ended' then raise exception 'offer_ended'; end if;
  update public.shop_offers set status = _status, updated_at = now() where id = _offer_id;
  if _status = 'ended' then
    update public.offer_claims set status = 'cancelled', cancelled_at = now(), updated_at = now()
      where offer_id = _offer_id and status = 'claimed';
  end if;
end;
$$;

-- Owner and staff: the shop's offers with today's places taken and used.
create or replace function public.owner_shop_offers(_business_id uuid)
returns table (
  id uuid, title text, deal_type text, deal_value integer, item_text text, days smallint[],
  start_time time, end_time time, valid_from date, valid_until date, places_per_day integer,
  status text, runs_today boolean, taken_today integer, used_today integer, used_total integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _today date := (public.offer_london_now())::date;
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b
    where b.id = _business_id and (b.owner_id = auth.uid() or public.is_active_staff_of(b.id, auth.uid()))
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select o.id, o.title, o.deal_type, o.deal_value, o.item_text, o.days, o.start_time, o.end_time,
           o.valid_from, o.valid_until, o.places_per_day, o.status, public.offer_runs_today(o),
           (select count(*)::integer from public.offer_claims c where c.offer_id = o.id and c.claim_date = _today and c.status in ('claimed', 'used')),
           (select count(*)::integer from public.offer_claims c where c.offer_id = o.id and c.claim_date = _today and c.status = 'used'),
           (select count(*)::integer from public.offer_claims c where c.offer_id = o.id and c.status = 'used')
    from public.shop_offers o
    where o.business_id = _business_id and o.status <> 'ended'
    order by o.status = 'live' desc, o.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------
-- Shopper: live offers (all shops, or one shop), with places left today and
-- my claim for today. The app sorts by distance using the shop's location.

create or replace function public.live_offers(_business_id uuid default null)
returns table (
  id uuid, business_id uuid, title text, deal_type text, deal_value integer, item_text text,
  days smallint[], start_time time, end_time time, valid_until date, places_per_day integer,
  runs_today boolean, places_left integer, my_claim_id uuid, my_code text, my_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _today date := (public.offer_london_now())::date;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  return query
    select o.id, o.business_id, o.title, o.deal_type, o.deal_value, o.item_text, o.days, o.start_time,
           o.end_time, o.valid_until, o.places_per_day, public.offer_runs_today(o),
           greatest(o.places_per_day - (select count(*)::integer from public.offer_claims c
                     where c.offer_id = o.id and c.claim_date = _today and c.status in ('claimed', 'used')), 0),
           mine.id, mine.code, mine.status
    from public.shop_offers o
    join public.businesses b on b.id = o.business_id and b.is_active and b.approval_status = 'approved'
    left join public.offer_claims mine
      on mine.offer_id = o.id and mine.user_id = auth.uid() and mine.claim_date = _today and mine.status <> 'cancelled'
    where o.status = 'live'
      and (_business_id is null or o.business_id = _business_id)
      and (o.valid_until is null or o.valid_until >= _today)
    order by public.offer_runs_today(o) desc, o.created_at desc
    limit 200;
end;
$$;

-- Shopper: claim a place for today. The offer row is locked first, so two taps
-- on the last place queue up and the second is told the offer is full. Joins
-- the shopper to the shop if they are not a member yet.

create or replace function public.claim_offer(_offer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _o public.shop_offers;
  _today date := (public.offer_london_now())::date;
  _taken integer;
  _mine public.offer_claims;
  _code text;
  _id uuid;
begin
  if _caller is null then raise exception 'not_signed_in' using errcode = '42501'; end if;

  select o.* into _o from public.shop_offers o
    join public.businesses b on b.id = o.business_id and b.is_active and b.approval_status = 'approved'
    where o.id = _offer_id
    for update of o;
  if not found then raise exception 'offer_not_found'; end if;
  if _o.status <> 'live' then raise exception 'offer_paused'; end if;
  if not public.offer_runs_today(_o) then raise exception 'offer_not_today'; end if;
  if exists (select 1 from public.businesses b where b.id = _o.business_id and b.owner_id = _caller) then
    raise exception 'own_shop';
  end if;

  select c.* into _mine from public.offer_claims c
    where c.offer_id = _offer_id and c.user_id = _caller and c.claim_date = _today and c.status <> 'cancelled';
  if found then
    -- Already claimed today: hand back the same code (a second tap is harmless).
    return jsonb_build_object('claim_id', _mine.id, 'code', _mine.code, 'status', _mine.status, 'already', true);
  end if;

  select count(*) into _taken from public.offer_claims c
    where c.offer_id = _offer_id and c.claim_date = _today and c.status in ('claimed', 'used');
  if _taken >= _o.places_per_day then raise exception 'offer_full'; end if;

  insert into public.memberships (user_id, business_id) values (_caller, _o.business_id)
    on conflict (user_id, business_id) do nothing;

  _code := public.offer_new_code();
  insert into public.offer_claims (offer_id, business_id, user_id, claim_date, code)
    values (_offer_id, _o.business_id, _caller, _today, _code)
    returning id into _id;
  return jsonb_build_object('claim_id', _id, 'code', _code, 'status', 'claimed', 'already', false,
                            'places_left', _o.places_per_day - _taken - 1);
end;
$$;

-- Shopper: give the place back.
create or replace function public.cancel_offer_claim(_claim_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _c public.offer_claims;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select c.* into _c from public.offer_claims c where c.id = _claim_id and c.user_id = auth.uid() for update;
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  if _c.status = 'cancelled' then return; end if;
  if _c.status <> 'claimed' then raise exception 'claim_not_open'; end if;
  update public.offer_claims set status = 'cancelled', cancelled_at = now(), updated_at = now() where id = _claim_id;
end;
$$;

-- Shopper: my claims, newest first (today's open ones first).
create or replace function public.my_offer_claims()
returns table (
  id uuid, offer_id uuid, business_id uuid, shop_name text, title text, deal_type text,
  deal_value integer, item_text text, start_time time, end_time time, claim_date date,
  code text, status text, used_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.offer_id, c.business_id, b.name, o.title, o.deal_type, o.deal_value, o.item_text,
         o.start_time, o.end_time, c.claim_date, c.code, c.status, c.used_at
  from public.offer_claims c
  join public.shop_offers o on o.id = c.offer_id
  join public.businesses b on b.id = c.business_id
  where c.user_id = auth.uid() and c.status <> 'cancelled'
  order by (c.status = 'claimed') desc, c.claimed_at desc
  limit 50
$$;

-- ---------------------------------------------------------------------
-- Till: owner or staff with scan permission redeems a code for their shop.
-- Same rules as redeem_winback_coupon. The claim is used, then one stamp goes
-- in by the same path as a scan (one insert into transactions, type 'stamp',
-- the claim id as client_ref so it can never be stamped twice). Shops that
-- record spend (pounds, tiers, points) take no stamp: the claim is still used
-- and the reply says why no stamp was added.

create or replace function public.redeem_offer_claim(_business_id uuid, _code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _caller uuid := auth.uid();
  _c public.offer_claims;
  _o public.shop_offers;
  _biz public.businesses;
  _today date := (public.offer_london_now())::date;
  _tx uuid;
  _reason text;
  _name text;
begin
  if _business_id is null or coalesce(trim(_code), '') = '' then
    raise exception 'invalid_arguments';
  end if;
  if not public.can_record_manual_spend(_business_id, _caller) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select c.* into _c from public.offer_claims c
    where c.code = upper(regexp_replace(_code, '\s', '', 'g')) and c.business_id = _business_id
    for update;
  if not found then raise exception 'offer_code_not_found'; end if;
  if _c.status = 'used' then raise exception 'offer_code_already_used'; end if;
  if _c.status = 'cancelled' then raise exception 'offer_code_cancelled'; end if;
  if _c.status = 'expired' or _c.claim_date < _today then raise exception 'offer_code_expired'; end if;

  select o.* into _o from public.shop_offers o where o.id = _c.offer_id;
  select b.* into _biz from public.businesses b where b.id = _business_id;

  if public.reward_model_records_spend(_biz.reward_model) then
    _reason := 'spend_shop';
  else
    begin
      insert into public.transactions (user_id, business_id, type, value, client_ref, note)
      values (_c.user_id, _business_id, 'stamp', 1, _c.id, 'Quiet-hour offer')
      returning id into _tx;
    exception when others then
      -- The offer is still used; the till is told the stamp did not go in.
      _reason := 'stamp_failed';
      _tx := null;
    end;
  end if;

  update public.offer_claims
    set status = 'used', used_at = now(), used_by = _caller, stamp_transaction_id = _tx, updated_at = now()
    where id = _c.id;

  select coalesce(nullif(btrim(p.first_name), ''), 'Customer') into _name from public.profiles p where p.id = _c.user_id;

  return jsonb_build_object(
    'user_id', _c.user_id, 'first_name', coalesce(_name, 'Customer'), 'code', _c.code,
    'title', _o.title, 'deal_type', _o.deal_type, 'deal_value', _o.deal_value, 'item_text', _o.item_text,
    'stamp_awarded', _tx is not null, 'reason', _reason
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Nightly: claims from earlier days that were never used become expired.

create or replace function public.expire_offer_claims()
returns integer
language sql
security definer
set search_path = ''
as $$
  with x as (
    update public.offer_claims set status = 'expired', updated_at = now()
    where status = 'claimed' and claim_date < (now() at time zone 'Europe/London')::date
    returning 1
  )
  select count(*)::integer from x
$$;

-- ---------------------------------------------------------------------
-- Who may run what.

revoke execute on function
  public.save_shop_offer(uuid, uuid, text, text, integer, text, smallint[], time, time, date, integer),
  public.set_shop_offer_status(uuid, text),
  public.owner_shop_offers(uuid),
  public.live_offers(uuid),
  public.claim_offer(uuid),
  public.cancel_offer_claim(uuid),
  public.my_offer_claims(),
  public.redeem_offer_claim(uuid, text),
  public.expire_offer_claims()
from public, anon, authenticated;

grant execute on function
  public.save_shop_offer(uuid, uuid, text, text, integer, text, smallint[], time, time, date, integer),
  public.set_shop_offer_status(uuid, text),
  public.owner_shop_offers(uuid),
  public.live_offers(uuid),
  public.claim_offer(uuid),
  public.cancel_offer_claim(uuid),
  public.my_offer_claims(),
  public.redeem_offer_claim(uuid, text)
to authenticated;

grant execute on function public.expire_offer_claims() to service_role;

-- 00:10 UTC every night (after midnight in London in winter and summer).
select cron.schedule('offer-claims-expire', '10 0 * * *', $$select public.expire_offer_claims()$$);
