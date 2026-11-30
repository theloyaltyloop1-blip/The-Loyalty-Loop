-- Outreach bot: phone Call list (admin panel, Growth -> Outreach bot -> Call list).
-- Nothing here sends anything. One row per shop to phone; the shop details are
-- imported by scripts/outreach-calls-import.mjs (service role, never committed),
-- and the admin records the call outcome and notes on the same row.
-- The rules that change over time (do-not-contact, stopped, already emailed)
-- are applied by the page from the existing outreach tables, not stored here.
--
-- Admin only, like every outreach table. Not applied to production yet.

create table public.outreach_calls (
  -- UK phone number in national form without spaces ("02036435125"): one row per number.
  id text primary key check (id ~ '^[0-9]{9,15}$'),
  name text not null default '',
  category text not null default '',
  address text not null default '',
  phone text not null default '',
  borough text not null default '',
  rating text not null default '',
  reviews integer not null default 0 check (reviews >= 0),
  website text not null default '',
  existing_loyalty text not null default 'unknown',
  email text not null default '' check (email = lower(email)),
  all_emails text[] not null default '{}',
  -- Call outcome, written by admins.
  outcome text not null default 'not-called'
    check (outcome in ('not-called', 'no-answer', 'callback', 'interested', 'not-interested', 'wrong-number')),
  callback_date date,
  notes text not null default '' check (length(notes) <= 2000),
  called_at timestamptz,
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (outcome <> 'callback' or callback_date is not null)
);

alter table public.outreach_calls enable row level security;
revoke all on public.outreach_calls from anon, authenticated;
create policy outreach_calls_admin_all on public.outreach_calls for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));
-- Admins read the list and write only the call columns; the shop details come
-- from the import (service role).
grant select on public.outreach_calls to authenticated;
grant update (outcome, callback_date, notes, called_at, updated_at) on public.outreach_calls to authenticated;

-- Record an outcome. "Not interested" on a shop with an email also puts that
-- address on do-not-contact (through outreach_stop_lead, same as "Said no").
-- Phone-only shops keep the outcome here: do-not-contact is keyed by email.
create or replace function public.outreach_set_call_outcome(
  _id text, _outcome text, _callback_date date default null, _notes text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.outreach_calls;
  dnc boolean := false;
  changed boolean;
begin
  if not public.has_role(auth.uid(), 'admin') then raise exception 'forbidden'; end if;
  if _outcome not in ('not-called', 'no-answer', 'callback', 'interested', 'not-interested', 'wrong-number') then
    raise exception 'unknown outcome';
  end if;
  if _outcome = 'callback' and _callback_date is null then raise exception 'Pick a date to call back'; end if;
  select * into c from public.outreach_calls where id = _id;
  if not found then raise exception 'That shop is not on the call list'; end if;
  changed := c.outcome is distinct from _outcome;

  if _outcome = 'not-interested' and c.email <> '' then
    insert into public.outreach_lead_state (email, shop) values (c.email, c.name)
      on conflict (email) do update set shop = case when public.outreach_lead_state.shop = '' then excluded.shop else public.outreach_lead_state.shop end;
    dnc := coalesce((public.outreach_stop_lead(c.email, 'Not interested (phone call)')->>'dnc')::boolean, false);
  end if;

  update public.outreach_calls set
    outcome = _outcome,
    callback_date = case when _outcome = 'callback' then _callback_date else null end,
    notes = coalesce(left(_notes, 2000), notes),
    called_at = case when _outcome = 'not-called' then null when changed then now() else called_at end,
    updated_at = now()
  where id = _id;

  if changed then
    insert into public.outreach_log (type, text)
    values ('call', 'Call: ' || c.name || ' → ' || _outcome || case when dnc then ' (added to do-not-contact)' else '' end);
  end if;
  return jsonb_build_object('dnc', dnc, 'noEmailOnFile', _outcome = 'not-interested' and c.email = '');
end
$$;

revoke execute on function public.outreach_set_call_outcome(text, text, date, text) from public, anon;
grant execute on function public.outreach_set_call_outcome(text, text, date, text) to authenticated;
