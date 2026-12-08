import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import EmbeddedPostgres from 'embedded-postgres';
import { freePort, as } from './fidel-fixture.mjs';

// Free class booking (20261209100000_class_booking.sql) against a small schema
// shaped like production's. The real reward_model_records_spend and
// refuse_stamps_at_spend_shops come from the programme migration. The stamp
// counter is a stand-in for handle_stamp_transaction (it only counts stamps).

const migrations = new URL('../../../../supabase/migrations/', import.meta.url);
const read = (name) => readFile(new URL(name, migrations), 'utf8');

function extractFunction(sql, name) {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  assert.ok(start >= 0, `function ${name} not found`);
  const rest = sql.slice(start);
  const m = rest.match(/\n(\$\$|\$function\$);/);
  assert.ok(m, `end of ${name} not found`);
  return rest.slice(0, m.index + m[0].length);
}

const fixture = String.raw`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create schema vault;
  create table vault.decrypted_secrets (name text, decrypted_secret text);
  create type public.transaction_type as enum ('stamp', 'spend', 'redeem');
  create table public.businesses (
    id uuid primary key default gen_random_uuid(), owner_id uuid not null, name text not null,
    is_active boolean not null default true, approval_status text not null default 'approved',
    reward_model text not null default 'stamp_legacy');
  create table public.profiles (id uuid primary key, first_name text);
  create table public.memberships (id uuid primary key default gen_random_uuid(), user_id uuid not null,
    business_id uuid not null, stamp_count integer not null default 0, unique (user_id, business_id));
  create table public.transactions (id uuid primary key default gen_random_uuid(), user_id uuid not null,
    business_id uuid not null, type public.transaction_type not null, value integer not null,
    client_ref uuid, created_at timestamptz not null default now());
  create unique index transactions_client_ref_key on public.transactions (client_ref) where client_ref is not null;
  create table public.notifications (id bigserial primary key, user_id uuid not null, business_id uuid,
    kind text not null default 'system', title text not null, body text, link text);
  create table public.user_roles (user_id uuid, role text);
  create function public.has_role(u uuid, r text) returns boolean language sql stable security definer as
    $$ select exists (select 1 from public.user_roles where user_id = u and role = r) $$;
  create function public.is_active_staff_of(b uuid, u uuid) returns boolean language sql stable as $$ select false $$;
  create function public.count_stamp() returns trigger language plpgsql as $$
    begin update public.memberships set stamp_count = stamp_count + new.value
      where user_id = new.user_id and business_id = new.business_id; return new; end $$;
`;

let pg, db, db2;
const owner = randomUUID(), otherOwner = randomUUID(), alice = randomUUID(), bob = randomUUID(), carol = randomUUID(), admin = randomUUID();
let shop, otherShop, spendShop;

const asUser = (uid, sql, params) => as(db, 'authenticated', uid, sql, params);
const rpc = (uid, fn, args = []) =>
  asUser(uid, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args).then((x) => x.rows[0].r);
const fails = (promise, text) => assert.rejects(promise, (e) => { assert.match(String(e.message), new RegExp(text)); return true; });

// A class far enough ahead to be bookable, on a London date.
const future = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
async function makeClass(uid, businessId, { capacity = 2, days = 3, start = '18:00', cutoff = 2, repeat = 0, title = 'Pilates' } = {}) {
  await rpc(uid, 'create_class', [businessId, title, 'Mat work', future(days), start, 60, capacity, cutoff, repeat]);
  return (await db.query(
    `select id from public.shop_classes where business_id = $1 and title = $2 order by created_at desc, starts_at desc limit 1`, [businessId, title])).rows[0].id;
}
const bookings = async (classId) => (await db.query(`select * from public.class_bookings where class_id = $1 order by booked_at`, [classId])).rows;
const stamps = async (u, b) => (await db.query(`select stamp_count from public.memberships where user_id=$1 and business_id=$2`, [u, b])).rows[0].stamp_count;
const startNow = (classId) => db.query(`update public.shop_classes set starts_at = now() - interval '10 minutes', ends_at = now() + interval '50 minutes' where id = $1`, [classId]);

before(async () => {
  const opts = (name) => ({
    databaseDir: join(tmpdir(), name + randomUUID()), port: 0, password: randomUUID(), user: 'postgres',
    persistent: false, authMethod: 'scram-sha-256', postgresFlags: ['-h', '127.0.0.1'], onLog: () => {}, onError: () => {},
  });
  const o = opts('class-booking-');
  o.port = await freePort();
  pg = new EmbeddedPostgres(o);
  await pg.initialise();
  await pg.start();
  db = pg.getPgClient('postgres', '127.0.0.1');
  db2 = pg.getPgClient('postgres', '127.0.0.1');
  await db.connect();
  await db2.connect();
  await db.query(fixture);
  const tiers = await read('20261020100000_programme_tiers_points.sql');
  await db.query(extractFunction(tiers, 'reward_model_records_spend'));
  await db.query(extractFunction(tiers, 'refuse_stamps_at_spend_shops'));
  await db.query(`
    create trigger a_refuse before insert on public.transactions for each row execute function public.refuse_stamps_at_spend_shops();
    create trigger z_count after insert on public.transactions for each row when (new.type = 'stamp') execute function public.count_stamp();`);
  await db.query(await read('20261209100000_class_booking.sql'));
  await db.query(`grant usage on schema public to authenticated, anon, service_role;
    grant select on public.businesses, public.profiles, public.memberships to authenticated;`);
  await db.query(`insert into public.user_roles values ($1, 'admin')`, [admin]);
  for (const u of [owner, otherOwner, alice, bob, carol, admin]) await db.query('insert into auth.users values ($1)', [u]);
  await db.query(`insert into public.profiles values ($1,'Alice'),($2,'Bob'),($3,'Carol')`, [alice, bob, carol]);
  const mk = async (o, name, model = 'stamp_legacy') =>
    (await db.query(`insert into public.businesses (owner_id, name, reward_model) values ($1,$2,$3) returning id`, [o, name, model])).rows[0].id;
  shop = await mk(owner, 'Flow Studio');
  otherShop = await mk(otherOwner, 'Other Gym');
  spendShop = await mk(owner, 'Spend Salon', 'spend_threshold');
  for (const b of [shop, otherShop, spendShop]) for (const u of [alice, bob, carol])
    await db.query('insert into public.memberships (user_id, business_id) values ($1,$2)', [u, b]);
});

after(async () => { await db?.end(); await db2?.end(); await pg?.stop(); });

test('owner adds a weekly class; London wall time holds across both clock changes', async () => {
  // 2027-03-21 is GMT, 2027-03-28 is BST (clocks forward); 2027-10-31 clocks back.
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role: 'authenticated', sub: owner })]);
  await db.query('set role authenticated');
  const n = await db.query(`select public.create_class($1,'Yoga',null,'2027-03-21','18:00',60,10,2,2) as n`, [shop]);
  await db.query('reset role');
  assert.equal(n.rows[0].n, 3);
  const rows = (await db.query(`select to_char(starts_at at time zone 'utc','YYYY-MM-DD HH24:MI') as utc, series_id from public.shop_classes where title='Yoga' order by starts_at`)).rows;
  assert.deepEqual(rows.map((r) => r.utc), ['2027-03-21 18:00', '2027-03-28 17:00', '2027-04-04 17:00']);
  assert.equal(new Set(rows.map((r) => r.series_id)).size, 1);
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role: 'authenticated', sub: owner })]);
  await db.query('set role authenticated');
  await db.query(`select public.create_class($1,'Autumn',null,'2027-10-24','09:30',45,10,2,1)`, [shop]);
  await db.query('reset role');
  const autumn = (await db.query(`select to_char(starts_at at time zone 'utc','YYYY-MM-DD HH24:MI') as utc from public.shop_classes where title='Autumn' order by starts_at`)).rows;
  assert.deepEqual(autumn.map((r) => r.utc), ['2027-10-24 08:30', '2027-10-31 09:30']);
});

test('owners can only manage their own shop; shoppers and strangers cannot create', async () => {
  await fails(rpc(otherOwner, 'create_class', [shop, 'X', null, future(3), '10:00', 60, 5, 2, 0]), 'not_allowed');
  await fails(rpc(alice, 'create_class', [shop, 'X', null, future(3), '10:00', 60, 5, 2, 0]), 'not_allowed');
  await fails(rpc(owner, 'create_class', [shop, 'Past', null, '2020-01-01', '10:00', 60, 5, 2, 0]), 'class_in_past');
  await fails(rpc(owner, 'create_class', [shop, 'Zero', null, future(3), '10:00', 60, 0, 2, 0]), 'capacity');
  await fails(asUser(null, `select public.create_class($1,'X',null,$2,'10:00',60,5,2,0)`, [shop, future(3)]), 'not_allowed');
});

test('direct writes are refused for everyone; reads follow the rules', async () => {
  const classId = await makeClass(owner, shop, { title: 'Read rules' });
  await rpc(alice, 'book_class', [classId]);
  await fails(asUser(owner, `insert into public.shop_classes (business_id,title,starts_at,ends_at,capacity) values ($1,'Hack',now()+interval '1 day',now()+interval '2 day',5)`, [shop]), 'permission denied');
  await fails(asUser(alice, `update public.shop_classes set capacity = 999 where id = $1`, [classId]), 'permission denied');
  await fails(asUser(alice, `insert into public.class_bookings (class_id,user_id) values ($1,$2)`, [classId, bob]), 'permission denied');
  await fails(asUser(owner, `delete from public.class_bookings`), 'permission denied');
  // shoppers see classes; only their own bookings
  assert.equal((await asUser(bob, `select 1 from public.shop_classes where id=$1`, [classId])).rowCount, 1);
  assert.equal((await asUser(bob, `select 1 from public.class_bookings where class_id=$1`, [classId])).rowCount, 0);
  assert.equal((await asUser(alice, `select 1 from public.class_bookings where class_id=$1`, [classId])).rowCount, 1);
  // the owner sees their shop's bookings; another shop's owner sees nothing
  assert.equal((await asUser(owner, `select 1 from public.class_bookings where class_id=$1`, [classId])).rowCount, 1);
  assert.equal((await asUser(otherOwner, `select 1 from public.class_bookings where class_id=$1`, [classId])).rowCount, 0);
  assert.equal((await asUser(admin, `select 1 from public.class_bookings where class_id=$1`, [classId])).rowCount, 1);
  // anon sees and runs nothing
  await fails(as(db, 'anon', null, `select * from public.shop_classes`), 'permission denied');
  await fails(as(db, 'anon', null, `select public.book_class($1)`, [classId]), 'permission denied');
  // other shop's owner cannot read attendees or the owner list
  await fails(rpc(otherOwner, 'class_attendees', [classId]), 'not_allowed');
  await fails(asUser(otherOwner, `select * from public.owner_classes($1)`, [shop]), 'not_allowed');
  // a hidden shop's classes are not visible to shoppers
  await db.query(`update public.businesses set is_active = false where id = $1`, [otherShop]);
  const hiddenClass = await makeClass(otherOwner, otherShop, { title: 'Hidden' });
  assert.equal((await asUser(bob, `select 1 from public.shop_classes where id=$1`, [hiddenClass])).rowCount, 0);
  assert.equal((await asUser(bob, `select * from public.upcoming_classes($1)`, [otherShop])).rowCount, 0);
  await fails(rpc(bob, 'book_class', [hiddenClass]), 'class_not_found');
  await db.query(`update public.businesses set is_active = true where id = $1`, [otherShop]);
});

test('booking: needs membership, once per class, shows spaces left and my booking', async () => {
  const classId = await makeClass(owner, shop, { capacity: 3, title: 'Spaces' });
  const stranger = randomUUID();
  await db.query('insert into auth.users values ($1)', [stranger]);
  await fails(rpc(stranger, 'book_class', [classId]), 'not_a_member');
  const b = await rpc(alice, 'book_class', [classId]);
  assert.equal(b.spaces_left, 2);
  await fails(rpc(alice, 'book_class', [classId]), 'already_booked');
  const list = (await asUser(alice, `select * from public.upcoming_classes($1)`, [shop])).rows.find((r) => r.id === classId);
  assert.equal(list.spaces_left, 2);
  assert.equal(list.my_status, 'booked');
  const bobView = (await asUser(bob, `select * from public.upcoming_classes($1)`, [shop])).rows.find((r) => r.id === classId);
  assert.equal(bobView.my_booking_id, null);
});

test('capacity: the last place goes to one of two simultaneous taps; full class refuses', async () => {
  const classId = await makeClass(owner, shop, { capacity: 1, title: 'Last place' });
  const tap = async (client, uid) => {
    await client.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role: 'authenticated', sub: uid })]);
    await client.query('set role authenticated');
    try { await client.query('select public.book_class($1)', [classId]); return 'ok'; }
    catch (e) { return e.message; } finally { await client.query('reset role'); }
  };
  const [x, y] = await Promise.all([tap(db, alice), tap(db2, bob)]);
  assert.deepEqual([x, y].sort(), ['class_full', 'ok']);
  assert.equal((await bookings(classId)).length, 1);
  await fails(rpc(carol, 'book_class', [classId]), 'class_full');
  const view = (await asUser(carol, `select * from public.upcoming_classes($1)`, [shop])).rows.find((r) => r.id === classId);
  assert.equal(view.spaces_left, 0);
});

test('ten taps at once on a 3-place class book exactly 3', async () => {
  const classId = await makeClass(owner, shop, { capacity: 3, title: 'Ten taps' });
  const users = Array.from({ length: 10 }, () => randomUUID());
  for (const u of users) {
    await db.query('insert into auth.users values ($1)', [u]);
    await db.query('insert into public.memberships (user_id, business_id) values ($1,$2)', [u, shop]);
  }
  const clients = users.map(() => pg.getPgClient('postgres', '127.0.0.1'));
  await Promise.all(clients.map((c) => c.connect()));
  const results = await Promise.all(clients.map(async (c, i) => {
    await c.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ role: 'authenticated', sub: users[i] })]);
    await c.query('set role authenticated');
    try { await c.query('select public.book_class($1)', [classId]); return 'ok'; } catch (e) { return e.message; }
  }));
  await Promise.all(clients.map((c) => c.end()));
  assert.equal(results.filter((r) => r === 'ok').length, 3);
  assert.equal(results.filter((r) => r === 'class_full').length, 7);
  assert.equal((await bookings(classId)).length, 3);
});

test('cancel: before the cut-off frees the place; after it is refused; rebook works; others cannot cancel', async () => {
  const classId = await makeClass(owner, shop, { capacity: 1, title: 'Cutoff', days: 3, cutoff: 2 });
  const { booking_id } = await rpc(alice, 'book_class', [classId]);
  await fails(rpc(bob, 'cancel_booking', [booking_id]), 'not_allowed');
  await rpc(alice, 'cancel_booking', [booking_id]);
  await rpc(alice, 'cancel_booking', [booking_id]); // second tap is harmless
  assert.equal((await bookings(classId))[0].status, 'cancelled');
  await rpc(bob, 'book_class', [classId]);                 // the freed place
  const again = await rpc(alice, 'book_class', [classId]).catch((e) => e.message);
  assert.equal(again, 'class_full');
  // inside the cut-off: class starts in 1 hour, cut-off 2 hours
  const soon = await makeClass(owner, shop, { capacity: 5, title: 'Soon' });
  const bk = await rpc(carol, 'book_class', [soon]);
  await db.query(`update public.shop_classes set starts_at = now() + interval '1 hour', ends_at = now() + interval '2 hours' where id = $1`, [soon]);
  await fails(rpc(carol, 'cancel_booking', [bk.booking_id]), 'too_late');
  // cut-off 0 allows cancelling right up to the start
  await db.query(`update public.shop_classes set cancel_cutoff_hours = 0 where id = $1`, [soon]);
  await rpc(carol, 'cancel_booking', [bk.booking_id]);
});

test('no booking of past or cancelled classes', async () => {
  const past = await makeClass(owner, shop, { title: 'Was today' });
  await startNow(past);
  await fails(rpc(alice, 'book_class', [past]), 'class_started');
  const gone = await makeClass(owner, shop, { title: 'Gone' });
  await rpc(owner, 'cancel_class', [gone, 'one']);
  await fails(rpc(alice, 'book_class', [gone]), 'class_cancelled');
  await fails(rpc(owner, 'cancel_class', [gone, 'one']), 'class_cancelled');
  assert.equal((await asUser(alice, `select * from public.upcoming_classes($1)`, [shop])).rows.some((r) => r.id === gone), false);
  await fails(rpc(alice, 'book_class', [randomUUID()]), 'class_not_found');
});

test('shop cancels: booked shoppers are cancelled and notified; "following" cancels the rest of a series', async () => {
  await rpc(owner, 'create_class', [shop, 'Series', null, future(5), '07:00', 45, 4, 2, 2]);
  const ids = (await db.query(`select id from public.shop_classes where title='Series' order by starts_at`)).rows.map((r) => r.id);
  assert.equal(ids.length, 3);
  await rpc(alice, 'book_class', [ids[1]]);
  await rpc(bob, 'book_class', [ids[2]]);
  await rpc(carol, 'book_class', [ids[0]]);
  const out = await rpc(owner, 'cancel_class', [ids[1], 'following']);
  assert.deepEqual(out, { classes: 2, notified: 2 });
  const state = (await db.query(`select id, cancelled_at is not null as c from public.shop_classes where title='Series'`)).rows;
  assert.deepEqual(state.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map((r) => r.c), [false, true, true]);
  assert.equal((await bookings(ids[1]))[0].cancelled_by, 'shop');
  assert.equal((await bookings(ids[0]))[0].status, 'booked');
  const notes = (await db.query(`select user_id, title, body, link from public.notifications where title='Class cancelled' and link = any($1)`, [ids.map((i) => 'class:' + i)])).rows;
  assert.deepEqual(notes.map((n) => n.user_id).sort(), [alice, bob].sort());
  assert.match(notes[0].body, /Series on .* has been cancelled by the shop/);
  await fails(rpc(otherOwner, 'cancel_class', [ids[0], 'one']), 'not_allowed');
});

test('owner edits: capacity cannot drop below bookings; moving the time notifies and re-arms the reminder', async () => {
  const classId = await makeClass(owner, shop, { capacity: 3, title: 'Edit me' });
  await rpc(alice, 'book_class', [classId]);
  await rpc(bob, 'book_class', [classId]);
  await fails(rpc(owner, 'update_class', [classId, 'Edit me', null, future(3), '18:00', 60, 1, 2]), 'capacity_below_booked');
  await db.query(`update public.class_bookings set reminder_sent_at = now() where class_id = $1`, [classId]);
  await rpc(owner, 'update_class', [classId, 'Edit me v2', 'New text', future(4), '19:15', 90, 5, 4]);
  const c = (await db.query(`select * from public.shop_classes where id=$1`, [classId])).rows[0];
  assert.equal(c.title, 'Edit me v2'); assert.equal(c.capacity, 5); assert.equal(c.cancel_cutoff_hours, 4);
  assert.equal((c.ends_at - c.starts_at) / 60000, 90);
  assert.equal((await db.query(`select 1 from public.class_bookings where class_id=$1 and reminder_sent_at is not null`, [classId])).rowCount, 0);
  assert.equal((await db.query(`select 1 from public.notifications where title='Class time changed' and link=$1`, ['class:' + classId])).rowCount, 2);
  await fails(rpc(otherOwner, 'update_class', [classId, 'x', null, future(4), '19:15', 60, 5, 2]), 'not_allowed');
});

test('attendance: attended gives one stamp by the normal path, once; no-show gives none; strangers refused', async () => {
  const classId = await makeClass(owner, shop, { capacity: 5, title: 'Attend' });
  const a = (await rpc(alice, 'book_class', [classId])).booking_id;
  const b = (await rpc(bob, 'book_class', [classId])).booking_id;
  await fails(rpc(owner, 'mark_class_attendance', [a, true]), 'class_not_started');
  await startNow(classId);
  await fails(rpc(otherOwner, 'mark_class_attendance', [a, true]), 'not_allowed');
  await fails(rpc(alice, 'mark_class_attendance', [a, true]), 'not_allowed');
  const before = await stamps(alice, shop);
  assert.deepEqual(await rpc(owner, 'mark_class_attendance', [a, true]), { status: 'attended', stamp_awarded: true, reason: null });
  assert.equal(await stamps(alice, shop), before + 1);
  const again = await rpc(owner, 'mark_class_attendance', [a, true]);   // double tap
  assert.equal(again.stamp_awarded, true);
  assert.equal(await stamps(alice, shop), before + 1);
  await fails(rpc(owner, 'mark_class_attendance', [a, false]), 'already_attended');
  assert.equal((await db.query(`select count(*)::int n from public.transactions where client_ref=$1`, [a])).rows[0].n, 1);
  const ns = await stamps(bob, shop);
  assert.deepEqual(await rpc(owner, 'mark_class_attendance', [b, false]), { status: 'no_show', stamp_awarded: false, reason: null });
  assert.equal(await stamps(bob, shop), ns);
  const att = (await asUser(owner, `select * from public.class_attendees($1)`, [classId])).rows;
  assert.deepEqual(att.map((r) => [r.first_name, r.status]).sort(), [['Alice', 'attended'], ['Bob', 'no_show']]);
  // no-show corrected to attended later is allowed and stamps once
  assert.equal((await rpc(owner, 'mark_class_attendance', [b, true])).stamp_awarded, true);
  assert.equal(await stamps(bob, shop), ns + 1);
});

test('attendance at a spend shop records the visit but adds no stamp; a cancelled booking cannot be marked', async () => {
  const classId = await makeClass(owner, spendShop, { title: 'Spend class' });
  const a = (await rpc(alice, 'book_class', [classId])).booking_id;
  const c = (await rpc(carol, 'book_class', [classId])).booking_id;
  await rpc(carol, 'cancel_booking', [c]);
  await startNow(classId);
  assert.deepEqual(await rpc(owner, 'mark_class_attendance', [a, true]), { status: 'attended', stamp_awarded: false, reason: 'spend_shop' });
  assert.equal(await stamps(alice, spendShop), 0);
  await fails(rpc(owner, 'mark_class_attendance', [c, true]), 'booking_cancelled');
});

test('a shopper who left the shop is attended without a stamp (not_a_member), not an error', async () => {
  const classId = await makeClass(owner, shop, { title: 'Left shop' });
  const a = (await rpc(bob, 'book_class', [classId])).booking_id;
  await db.query(`delete from public.memberships where user_id=$1 and business_id=$2`, [bob, shop]);
  await startNow(classId);
  assert.deepEqual(await rpc(owner, 'mark_class_attendance', [a, true]), { status: 'attended', stamp_awarded: false, reason: 'not_a_member' });
  await db.query('insert into public.memberships (user_id, business_id) values ($1,$2)', [bob, shop]);
});

test('reminders: one per booking 3 hours before, not for late bookings, not twice, not for cancelled', async () => {
  const mk = async (title, hours) => {
    const id = await makeClass(owner, shop, { capacity: 9, title });
    await db.query(`update public.shop_classes set starts_at = now() + ($2 || ' minutes')::interval, ends_at = now() + ($2 || ' minutes')::interval + interval '1 hour' where id=$1`, [id, String(hours * 60)]);
    return id;
  };
  const dueClass = await mk('Due', 2);
  const farClass = await mk('Far', 10);
  const lateClass = await mk('Late booked', 2);
  const goneClass = await mk('Gone later', 2);
  for (const [c, u] of [[dueClass, alice], [farClass, alice], [lateClass, bob], [goneClass, carol]]) await rpc(u, 'book_class', [c]);
  // booked long ago, except the late one which was booked just now (inside the window)
  await db.query(`update public.class_bookings set booked_at = now() - interval '2 days' where class_id = any($1)`, [[dueClass, farClass, goneClass]]);
  await rpc(owner, 'cancel_class', [goneClass, 'one']);
  const first = (await as(db, 'service_role', null, `select * from public.claim_due_class_reminders()`)).rows;
  assert.deepEqual(first.map((r) => r.user_id), [alice]);
  const note = (await db.query(`select * from public.notifications where title='Class reminder' and link=$1`, ['class:' + dueClass])).rows;
  assert.equal(note.length, 1);
  assert.match(note[0].body, /^Due at Flow Studio starts /);
  assert.equal((await as(db, 'service_role', null, `select * from public.claim_due_class_reminders()`)).rowCount, 0); // not twice
  assert.equal((await db.query(`select 1 from public.notifications where title='Class reminder' and link=any($1)`, [['class:' + farClass, 'class:' + lateClass, 'class:' + goneClass]])).rowCount, 0);
  await fails(asUser(alice, `select * from public.claim_due_class_reminders()`), 'permission denied');
  await fails(asUser(owner, `select public.class_reminders_secret_ok('x')`), 'permission denied');
});

test('reminder secret check reads the Vault secret', async () => {
  const secret = 'a'.repeat(40);
  await db.query(`insert into vault.decrypted_secrets values ('class_reminders_secret', $1)`, [secret]);
  assert.equal((await as(db, 'service_role', null, `select public.class_reminders_secret_ok($1) as ok`, [secret])).rows[0].ok, true);
  assert.equal((await as(db, 'service_role', null, `select public.class_reminders_secret_ok($1) as ok`, ['b'.repeat(40)])).rows[0].ok, false);
  assert.equal((await as(db, 'service_role', null, `select public.class_reminders_secret_ok('short') as ok`)).rows[0].ok, false);
});
