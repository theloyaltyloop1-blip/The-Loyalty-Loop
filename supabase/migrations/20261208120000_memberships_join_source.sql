-- "Joins from your website": where a shopper's membership came from.
-- NOT APPLIED. Written 2026-12-08 for the owner's yes.
--
-- Additive and safe for every app version on phones:
--  * nullable, no default: existing rows stay NULL and old apps never send it;
--  * a short allowed list: 'web' (the shop's website button), 'qr' (poster or QR),
--    'link' (a shared link);
--  * set only when the membership is first made. A trigger keeps the first value on
--    every later update, so a member cannot change it afterwards (and neither can an app).
-- It is client-supplied, so the Business app shows it as a count of joins, not as proof.
-- The existing row-level policies are unchanged: members insert their own row, owners read
-- their shop's rows. `authenticated` has table-level INSERT/SELECT, so the new column is
-- covered without a new grant (checked read-only against production on 2026-12-08).

begin;

alter table public.memberships
  add column if not exists join_source text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.memberships'::regclass and conname = 'memberships_join_source_check'
  ) then
    alter table public.memberships
      add constraint memberships_join_source_check
      check (join_source is null or join_source in ('web', 'qr', 'link'));
  end if;
end $$;

create or replace function public.memberships_keep_join_source()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.join_source := old.join_source;
  return new;
end;
$$;

drop trigger if exists memberships_keep_join_source on public.memberships;
create trigger memberships_keep_join_source
  before update on public.memberships
  for each row
  execute function public.memberships_keep_join_source();

commit;

-- Rollback (drops only what this file added):
--   drop trigger if exists memberships_keep_join_source on public.memberships;
--   drop function if exists public.memberships_keep_join_source();
--   alter table public.memberships drop constraint if exists memberships_join_source_check;
--   alter table public.memberships drop column if exists join_source;
