import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {startFidelDatabase,as} from './fidel-fixture.mjs';

// "Ask a person to check this" (20261201130000_verification_human_review.sql),
// on top of 20261109120000_business_verification_ai.sql, on a disposable PostgreSQL.

const read = name => readFile(new URL(`../../../../supabase/migrations/${name}`,import.meta.url),'utf8');

test('Business verification: owner asks a person to check', async t => {
 const f=await startFidelDatabase('business-verification-human-'); const db=f.client;
 try {
  await db.query(`
   create type public.business_approval_status as enum ('pending','approved','rejected');
   alter table businesses
     add column if not exists updated_at timestamptz not null default now(),
     add column if not exists postcode text,
     add column if not exists slug text,
     add column if not exists category text,
     add column if not exists google_place_id text,
     add column if not exists approval_status business_approval_status not null default 'approved',
     add column if not exists approved_at timestamptz,
     add column if not exists verification_status text not null default 'unverified',
     add column if not exists verification_submitted_at timestamptz,
     add column if not exists verification_reviewed_at timestamptz,
     add column if not exists trending boolean not null default false,
     add column if not exists trending_position smallint;
   create table public.business_private (
     business_id uuid primary key references businesses(id) on delete cascade,
     verification_document_path text, verification_document_label text,
     verification_rejection_reason text, verification_reviewed_by uuid,
     approved_by uuid, rejection_reason text);
   alter table profiles add column if not exists email text;
   create table public.platform_audit_log (id uuid primary key default gen_random_uuid(), actor_id uuid,
     action text not null, target_type text not null, target_id text, detail jsonb not null default '{}', created_at timestamptz not null default now());
   create schema business_activation_private;
   create table business_activation_private.capabilities (backend int, transaction_id bigint, business_id uuid, owner_id uuid, target_active boolean);
   create function public.join_requested_shop(p_place_id text, p_business_id uuid) returns void language sql as $$ select $$;
   create function public.enforce_business_insert_defaults() returns trigger language plpgsql as $$ begin return new; end $$;
   create trigger enforce_business_insert_defaults before insert on businesses for each row execute function enforce_business_insert_defaults();
   alter table businesses enable row level security;
   create policy b_read on businesses for select using (true);
   create policy b_insert on businesses for insert to authenticated with check (owner_id = auth.uid());
   create policy b_update on businesses for update to authenticated using (owner_id = auth.uid() or public.has_role(auth.uid(),'admin'));
   grant select, insert, update on businesses to authenticated;
   grant select on business_private to authenticated;
   grant all on all tables in schema public to service_role;
   grant usage on schema public to service_role, authenticated;`);
  // The real update-scope trigger: owners must never be able to verify themselves.
  await db.query(await read('20261109120000_business_verification_ai.sql'));
  await db.query("create trigger enforce_businesses_update_scope before update on businesses for each row execute function enforce_businesses_update_scope()");
  const sql = await read('20261201130000_verification_human_review.sql');
  await db.query(sql);
  await db.query(sql); // re-runnable
  await db.query('grant all on public.business_verification_checks, public.business_verification_settings to service_role');

  const [owner,other,adminUser]=[randomUUID(),randomUUID(),randomUUID()];
  await db.query('insert into auth.users select unnest($1::uuid[])',[[owner,other,adminUser]]);
  await db.query('insert into test_admins values ($1)',[adminUser]);
  const svc=(q,p)=>as(db,'service_role',null,q,p);
  const asOwner=(q,p,uid=owner)=>as(db,'authenticated',uid,q,p);
  const asAdmin=(q,p)=>as(db,'authenticated',adminUser,q,p);
  const shopRow=async id=>(await db.query('select * from businesses where id=$1',[id])).rows[0];
  const newShop=async(uid=owner,name='Bean There')=>{
   const id=randomUUID();
   await as(db,'authenticated',uid,"insert into businesses(id,owner_id,name,postcode) values($1,$2,$3,'M4 1HN')",[id,uid,name]);
   return id;
  };
  const submit=async(id,path)=>{
   await db.query('insert into business_private(business_id,verification_document_path) values($1,$2) on conflict (business_id) do update set verification_document_path=excluded.verification_document_path',[id,path]);
   await db.query("update businesses set verification_status='pending', verification_submitted_at=now() where id=$1",[id]);
  };
  const check=async(id,uid,path,over={})=>{
   const c={decision:'rejected',decided_by:'ai',mode:'live',owner_message:'Upload a rates bill.',...over};
   return (await svc(`insert into business_verification_checks(business_id,owner_id,document_path,route,mode,decision,decided_by,owner_message,extraction)
     values($1,$2,$3,'sole_trader',$4,$5,$6,$7,'{"summary_for_reviewer":"AI summary"}') returning id`,[id,uid,path,c.mode,c.decision,c.decided_by,c.owner_message])).rows[0].id;
  };
  const ask=(id,note,uid=owner)=>asOwner('select public.request_human_verification_review($1,$2) as t',[id,note],uid);
  const rejectedShop=async(name,uid=owner)=>{
   const id=await newShop(uid,name); const path=`${uid}/${id}.png`;
   await submit(id,path); const c=await check(id,uid,path);
   await svc('select public.apply_business_verification($1)',[c]);
   return {id,path,c};
  };

  await t.test('a rejected owner asks a person: stored on the check, shown in the admin queue with AI summary and note', async()=>{
   const {id,c}=await rejectedShop('Rejected Cafe');
   assert.equal((await shopRow(id)).verification_status,'rejected');
   assert.equal((await asAdmin('select * from public.admin_pending_business_verifications() where id=$1',[id])).rows.length,0,'not queued before asking');
   await ask(id,'  My shop trades under another name\u0007 ');
   const row=(await db.query('select * from business_verification_checks where id=$1',[c])).rows[0];
   assert.ok(row.human_review_requested_at); assert.equal(row.human_review_note,'My shop trades under another name');
   const q=(await asAdmin('select * from public.admin_pending_business_verifications() where id=$1',[id])).rows;
   assert.equal(q.length,1); assert.equal(q[0].human_review_note,'My shop trades under another name'); assert.ok(q[0].human_review_requested_at);
   const listed=(await asAdmin('select * from public.admin_business_verification_checks(false)')).rows.find(x=>x.id===c);
   assert.equal(listed.extraction.summary_for_reviewer,'AI summary'); assert.equal(listed.human_review_note,'My shop trades under another name');
   const mine=(await asOwner('select * from public.my_business_verification($1)',[id])).rows[0];
   assert.ok(mine.human_review_requested_at); assert.equal(mine.human_review_resolved_at,null);
   assert.equal((await db.query("select count(*)::int n from platform_audit_log where action='verification_human_review_requested' and target_id=$1",[id])).rows[0].n,1);
  });

  await t.test('asking is never the same as being verified, and the update guard still holds', async()=>{
   const {id}=await rejectedShop('Still Rejected'); await ask(id,null);
   const s=await shopRow(id);
   assert.equal(s.verification_status,'rejected');
   await assert.rejects(asOwner("update businesses set verification_status='verified' where id=$1",[id]),/owners can only submit/);
   await assert.rejects(asOwner("update businesses set approval_status='pending' where id=$1",[id]),/only be changed by an admin/);
   await assert.rejects(asOwner("update business_verification_checks set human_review_resolved_at=now()"),/permission denied/);
  });

  await t.test('a second request on the same result is refused', async()=>{
   const {id}=await rejectedShop('Twice'); await ask(id,'one');
   await assert.rejects(ask(id,'two'),/already checking/);
  });

  await t.test('only the owner, only for a rejected or undecided latest result', async()=>{
   const {id}=await rejectedShop('Not Yours');
   await assert.rejects(ask(id,null,other),/not your business/);
   await assert.rejects(asAdmin('select public.request_human_verification_review($1,null)',[id]),/not your business/);
   const none=await newShop(owner,'No Check Yet');
   await assert.rejects(ask(none,null),/no result for a person/);
   const ok=await newShop(owner,'Approved Check'); await submit(ok,`${owner}/ok.png`);
   await check(ok,owner,`${owner}/ok.png`,{decision:'approved',owner_message:null});
   await assert.rejects(ask(ok,null),/no result for a person/);
   await asAdmin("update businesses set verification_status='verified' where id=$1",[ok]);
   await assert.rejects(ask(ok,null),/already verified/);
  });

  await t.test('needs_review results can be asked about too; an older document result cannot', async()=>{
   const id=await newShop(owner,'Undecided'); await submit(id,`${owner}/u.png`);
   await check(id,owner,`${owner}/u.png`,{decision:'needs_review',decided_by:'error',owner_message:null});
   await submit(id,`${owner}/u2.png`); // newer document, not yet checked
   await assert.rejects(ask(id,null),/wait for its result/);
   await submit(id,`${owner}/u.png`);
   await ask(id,null);
   assert.equal((await asAdmin('select * from public.admin_pending_business_verifications() where id=$1',[id])).rows.length,1);
  });

  await t.test('note length limit and rate limit (3 per shop per 24 hours)', async()=>{
   const {id}=await rejectedShop('Chatty');
   await assert.rejects(ask(id,'x'.repeat(501)),/under 500/);
   const shop=await newShop(owner,'Rate Limited');
   for(let i=0;i<3;i++){
    const path=`${owner}/r${i}.png`; await submit(shop,path); await check(shop,owner,path); await ask(shop,`try ${i}`);
   }
   const path=`${owner}/r3.png`; await submit(shop,path); await check(shop,owner,path);
   await assert.rejects(ask(shop,'again'),/too many requests/);
   await db.query("update business_verification_checks set human_review_requested_at=now()-interval '2 days' where business_id=$1 and human_review_requested_at is not null",[shop]);
   await ask(shop,'next day');
  });

  await t.test('an admin decision closes the request and removes it from the queue', async()=>{
   const {id,c}=await rejectedShop('Appeal Approved'); await ask(id,'please');
   await asAdmin('select public.admin_review_business_verification($1,true)',[id]);
   const s=await shopRow(id); assert.equal(s.verification_status,'verified'); assert.equal(s.approval_status,'approved');
   const row=(await db.query('select * from business_verification_checks where id=$1',[c])).rows[0];
   assert.ok(row.human_review_resolved_at); assert.equal(row.human_review_resolved_by,adminUser);
   assert.equal((await asAdmin('select * from public.admin_pending_business_verifications() where id=$1',[id])).rows.length,0);

   const r=await rejectedShop('Appeal Declined'); await ask(r.id,null);
   await asAdmin("select public.admin_review_business_verification($1,false,'Still not enough')",[r.id]);
   assert.equal((await shopRow(r.id)).verification_status,'rejected');
   assert.equal((await asAdmin('select * from public.admin_pending_business_verifications() where id=$1',[r.id])).rows.length,0,'resolved requests leave the queue');
   await assert.rejects(ask(r.id,'again'),/already checked/);
   const mine=(await asOwner('select * from public.my_business_verification($1)',[r.id])).rows[0];
   assert.ok(mine.human_review_resolved_at);
   await assert.rejects(asOwner('select * from public.admin_pending_business_verifications()'),/admin only/);
  });
 } finally { await f.stop(); }
});
