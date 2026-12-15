-- Table bookings: email the shopper when a request is received, confirmed,
-- declined or cancelled, and let staff see a scanned customer's booking.
-- Additive only: one trigger function, one trigger, one read function.
-- Nothing here can block or undo a booking: every failure is swallowed.

create or replace function public.table_booking_email_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _secret text;
  _event text;
begin
  if tg_op = 'INSERT' then
    _event := 'requested';
  elsif new.status is distinct from old.status and new.status in ('confirmed', 'declined', 'cancelled') then
    _event := new.status;
  else
    return new;
  end if;
  begin
    select decrypted_secret into _secret from vault.decrypted_secrets where name = 'SHOP_REQUEST_NOTIFY_SECRET' limit 1;
    if _secret is not null then
      perform net.http_post(
        url := 'https://tgukdabfvvoywawmzbdo.supabase.co/functions/v1/send-table-booking-email',
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-shop-request-secret', _secret),
        body := jsonb_build_object('booking_id', new.id, 'event', _event),
        timeout_milliseconds := 30000
      );
    end if;
  exception when others then
    raise warning 'Table booking email unavailable';
  end;
  return new;
end;
$$;

revoke all on function public.table_booking_email_trigger() from public, anon, authenticated;

drop trigger if exists table_bookings_email on public.table_bookings;
create trigger table_bookings_email
  after insert or update of status on public.table_bookings
  for each row execute function public.table_booking_email_trigger();

-- Staff scan a customer's QR: their open table bookings at this shop, today onwards.
create or replace function public.member_table_bookings(_business_id uuid, _user_id uuid)
returns table (id uuid, starts_at timestamptz, party_size integer, note text, status text)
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
    select k.id, k.starts_at, k.party_size, k.note, k.status
    from public.table_bookings k
    where k.business_id = _business_id and k.user_id = _user_id
      and k.status in ('requested', 'confirmed')
      and k.starts_at >= now() - interval '3 hours'
    order by k.starts_at asc
    limit 5;
end;
$$;

revoke all on function public.member_table_bookings(uuid, uuid) from public, anon;
grant execute on function public.member_table_bookings(uuid, uuid) to authenticated;
