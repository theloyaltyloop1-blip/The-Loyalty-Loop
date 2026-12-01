-- "Ask a person to check this": human review of an automatic verification result
-- (UK GDPR Article 22). Design: docs/BUSINESS_VERIFICATION_AI_2026-11-09.md
--
-- An owner whose latest check was rejected or needs_review can ask a person to
-- look. The request is stored on that check row. Nothing on `businesses` is
-- written by the owner, so enforce_businesses_update_scope keeps its guarantee:
-- only an admin (or the service role) can ever set `verified`.

alter table public.business_verification_checks
  add column if not exists human_review_requested_at timestamptz,
  add column if not exists human_review_note text,
  add column if not exists human_review_resolved_at timestamptz,
  add column if not exists human_review_resolved_by uuid;

alter table public.business_verification_checks
  drop constraint if exists business_verification_checks_human_note_len;
alter table public.business_verification_checks
  add constraint business_verification_checks_human_note_len
  check (human_review_note is null or char_length(human_review_note) <= 500);

create index if not exists business_verification_checks_human_open_idx
  on public.business_verification_checks (human_review_requested_at)
  where human_review_requested_at is not null and human_review_resolved_at is null;

-- ---------------------------------------------------------------------
-- Owner: ask a person to check the latest result. Returns the request time.
create or replace function public.request_human_verification_review(_business_id uuid, _note text default null)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  b public.businesses;
  c public.business_verification_checks;
  _clean text := nullif(btrim(regexp_replace(coalesce(_note, ''), '[[:cntrl:]]', ' ', 'g')), '');
  _recent int;
  _now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into b from public.businesses where id = _business_id and owner_id = auth.uid() for update;
  if not found then
    raise exception 'not your business' using errcode = '42501';
  end if;
  if b.verification_status = 'verified' then
    raise exception 'your business is already verified';
  end if;
  if _clean is not null and char_length(_clean) > 500 then
    raise exception 'please keep your note under 500 characters';
  end if;

  select * into c from public.business_verification_checks
    where business_id = _business_id order by created_at desc limit 1 for update;
  if not found or c.decision not in ('rejected', 'needs_review') then
    raise exception 'there is no result for a person to check';
  end if;
  -- The result must be for the document currently on file (not an older one).
  if not exists (select 1 from public.business_private p
                 where p.business_id = _business_id and p.verification_document_path = c.document_path) then
    raise exception 'upload your document and wait for its result first';
  end if;
  if c.human_review_requested_at is not null then
    if c.human_review_resolved_at is null then
      raise exception 'a person is already checking this';
    end if;
    raise exception 'a person has already checked this result. Upload a new document to try again';
  end if;

  -- Rate limit: 3 requests per shop per 24 hours.
  select count(*) into _recent from public.business_verification_checks
    where business_id = _business_id and human_review_requested_at > _now - interval '24 hours';
  if _recent >= 3 then
    raise exception 'too many requests today. Please try again tomorrow';
  end if;

  update public.business_verification_checks
    set human_review_requested_at = _now, human_review_note = _clean
    where id = c.id;

  insert into public.platform_audit_log (actor_id, action, target_type, target_id, detail)
  values (auth.uid(), 'verification_human_review_requested', 'business', _business_id::text,
          jsonb_build_object('check_id', c.id, 'decision', c.decision, 'has_note', _clean is not null));
  return _now;
end;
$$;
revoke all on function public.request_human_verification_review(uuid, text) from public, anon;
grant execute on function public.request_human_verification_review(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- Owner: latest result, now with the human-review state.
drop function if exists public.my_business_verification(uuid);
create function public.my_business_verification(_business_id uuid)
returns table (decision text, owner_message text, created_at timestamptz, mode text,
               human_review_requested_at timestamptz, human_review_resolved_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.businesses where id = _business_id and owner_id = auth.uid()) then
    raise exception 'not your business' using errcode = '42501';
  end if;
  return query
    select c.decision, c.owner_message, c.created_at, public.business_verification_mode(),
           c.human_review_requested_at, c.human_review_resolved_at
    from public.business_verification_checks c
    where c.business_id = _business_id
    order by c.created_at desc
    limit 1;
end;
$$;
revoke all on function public.my_business_verification(uuid) from public, anon;
grant execute on function public.my_business_verification(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Admin queue: also lists rejected shops whose owner asked for a person.
drop function if exists public.admin_pending_business_verifications();
create function public.admin_pending_business_verifications()
returns table(id uuid, name text, slug text, category text, owner_id uuid, owner_email text,
              verification_document_path text, verification_document_label text,
              verification_submitted_at timestamp with time zone,
              human_review_requested_at timestamptz, human_review_note text)
language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'admin only';
  end if;

  return query
    select b.id, b.name, b.slug, b.category, b.owner_id, p.email,
           bp.verification_document_path, bp.verification_document_label, b.verification_submitted_at,
           case when h.human_review_resolved_at is null then h.human_review_requested_at end,
           case when h.human_review_resolved_at is null then h.human_review_note end
    from public.businesses b
    left join public.profiles p on p.id = b.owner_id
    left join public.business_private bp on bp.business_id = b.id
    left join lateral (
      select c.human_review_requested_at, c.human_review_note, c.human_review_resolved_at
      from public.business_verification_checks c
      where c.business_id = b.id
      order by c.created_at desc limit 1
    ) h on true
    where b.verification_status = 'pending'
       or (b.verification_status = 'rejected'
           and h.human_review_requested_at is not null and h.human_review_resolved_at is null)
    order by (h.human_review_requested_at is not null and h.human_review_resolved_at is null) desc,
             h.human_review_requested_at asc nulls last,
             b.verification_submitted_at asc nulls last;
end;
$function$;
revoke all on function public.admin_pending_business_verifications() from public, anon;
grant execute on function public.admin_pending_business_verifications() to authenticated;

-- Admin: the checks list carries the request and note.
drop function if exists public.admin_business_verification_checks(boolean, int);
create function public.admin_business_verification_checks(_only_spot_check boolean default false, _limit int default 50)
returns table (
  id uuid, business_id uuid, business_name text, owner_email text, document_path text,
  route text, mode text, decision text, decided_by text, reasons text[], owner_message text,
  extraction jsonb, extraction_alt jsonb, register_result jsonb, ai_decision jsonb,
  register_checked boolean, spot_check boolean, spot_checked_at timestamptz, spot_check_ok boolean,
  applied_at timestamptz, created_at timestamptz,
  human_review_requested_at timestamptz, human_review_note text, human_review_resolved_at timestamptz
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
    select c.id, c.business_id, b.name, p.email, c.document_path,
           c.route, c.mode, c.decision, c.decided_by, c.reasons, c.owner_message,
           c.extraction, c.extraction_alt, c.register_result, c.ai_decision,
           c.register_checked, c.spot_check, c.spot_checked_at, c.spot_check_ok,
           c.applied_at, c.created_at,
           c.human_review_requested_at, c.human_review_note, c.human_review_resolved_at
    from public.business_verification_checks c
    join public.businesses b on b.id = c.business_id
    left join public.profiles p on p.id = c.owner_id
    where not _only_spot_check
       or (c.spot_check and c.spot_checked_at is null and c.applied_at is not null and c.decision = 'approved')
    order by c.created_at desc
    limit least(greatest(coalesce(_limit, 50), 1), 200);
end;
$$;
revoke all on function public.admin_business_verification_checks(boolean, int) from public, anon;
grant execute on function public.admin_business_verification_checks(boolean, int) to authenticated;

-- Admin decision: same as before, and it closes any open human-review request.
create or replace function public.admin_review_business_verification(_business_id uuid, _approve boolean, _reason text default null)
returns public.businesses
language plpgsql security definer set search_path = public as $$
declare
  _result public.businesses;
  _before public.businesses;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'admin only';
  end if;

  select * into _before from public.businesses where id = _business_id for update;
  if not found then
    raise exception 'business not found';
  end if;

  update public.businesses
  set verification_status = case when _approve then 'verified' else 'rejected' end,
      verification_reviewed_at = now(),
      approval_status = case when _approve and approval_status = 'pending'
                             then 'approved'::business_approval_status else approval_status end,
      approved_at = case when _approve and approval_status = 'pending' then now() else approved_at end
  where id = _business_id
  returning * into _result;

  insert into public.business_private (business_id, verification_reviewed_by, verification_rejection_reason)
  values (_business_id, auth.uid(), case when _approve then null else _reason end)
  on conflict (business_id) do update
    set verification_reviewed_by = excluded.verification_reviewed_by,
        verification_rejection_reason = excluded.verification_rejection_reason;

  update public.business_verification_checks
    set human_review_resolved_at = now(), human_review_resolved_by = auth.uid()
    where business_id = _business_id
      and human_review_requested_at is not null and human_review_resolved_at is null;

  if _approve and _before.approval_status = 'pending' and _before.google_place_id is not null and _before.is_active then
    begin
      perform public.join_requested_shop(_before.google_place_id, _before.id);
    exception when others then
      null;
    end;
  end if;

  return _result;
end;
$$;
