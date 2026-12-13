-- Review prompt: about an hour after a shopper uses their card at a shop, send
-- one push asking them to review the shop (in the app and on Google). Tapping it
-- opens the shop page at Reviews, where the "Review on Google" button lives.
--
-- At most one prompt per shopper per shop every 30 days, and none if they have
-- reviewed that shop in the app in the last 30 days.
--
-- Push delivery reuses send-user-push's server route, authorised by the existing
-- SHOP_REQUEST_NOTIFY_SECRET (already in the vault and in the function's env).
-- Deploy send-user-push BEFORE applying this migration.
--
-- To switch it off: select cron.unschedule('review-prompt-sweep');

create or replace function public.sweep_review_prompts() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  item record;
  secret text;
  new_id uuid;
  n integer := 0;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'SHOP_REQUEST_NOTIFY_SECRET' limit 1;

  -- Visits from 60 to 75 minutes ago. The 15-minute window covers a missed run;
  -- the 30-day check below stops a second prompt for the same visit.
  for item in
    select t.user_id, t.business_id, b.name
    from public.transactions t
    join public.businesses b on b.id = t.business_id
    where t.created_at <= now() - interval '60 minutes'
      and t.created_at > now() - interval '75 minutes'
      and t.voided_at is null
      and t.user_id is not null
      and b.is_active
      and b.approval_status = 'approved'
    group by t.user_id, t.business_id, b.name
  loop
    if exists (
      select 1 from public.notifications x
      where x.user_id = item.user_id and x.business_id = item.business_id
        and x.kind = 'review_prompt' and x.created_at > now() - interval '30 days'
    ) or exists (
      select 1 from public.reviews r
      where r.user_id = item.user_id and r.business_id = item.business_id
        and r.updated_at > now() - interval '30 days'
    ) then
      continue;
    end if;

    insert into public.notifications (user_id, business_id, kind, title, body)
    values (item.user_id, item.business_id, 'review_prompt',
            'How was ' || item.name || '?',
            'Tap to leave a quick review on The Loyalty Loop and Google ⭐')
    returning id into new_id;
    n := n + 1;

    if secret is not null then
      begin
        perform net.http_post(
          url := 'https://tgukdabfvvoywawmzbdo.supabase.co/functions/v1/send-user-push',
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-shop-request-secret', secret),
          body := jsonb_build_object('review_prompt_id', new_id),
          timeout_milliseconds := 30000
        );
      exception when others then
        raise warning 'Review prompt push unavailable';
      end;
    end if;
  end loop;
  return n;
end $$;

revoke execute on function public.sweep_review_prompts() from public, anon, authenticated;
grant execute on function public.sweep_review_prompts() to service_role;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'review-prompt-sweep') then
    perform cron.unschedule('review-prompt-sweep');
  end if;
end
$$;

select cron.schedule('review-prompt-sweep', '* * * * *', $$select public.sweep_review_prompts()$$);
