import assert from "node:assert/strict";
import { test } from "node:test";
import { handleBookingApi, sha256Hex } from "./booking-api-core.ts";

const KEY = "llb_" + "a".repeat(64);
const BID = "11111111-2222-3333-4444-555555555555";
const info = (over = {}) => ({ key_id: "k", business_id: BID, allowed_origins: [], shop_name: "Cafe <One>", enabled: true, max_party_size: 6, booking_window_days: 30, slot_minutes: 30, cancel_cutoff_hours: 2, ...over });

function make({ key = info(), request, details, sent = [] } = {}) {
  const seen = { hash: null, request: null };
  const store = {
    key: async (h) => { seen.hash = h; return key; },
    slots: async () => [{ slot_time: "18:00:00", starts_at: "2027-01-05T18:00:00Z", covers_left: 4 }],
    request: async (i) => { seen.request = i; if (request) return request(i); return { booking_id: BID, starts_at: "2027-01-05T18:00:00Z", status: "requested" }; },
    get: async () => null,
    cancel: async () => ({ status: "cancelled" }),
    emailDetails: async () => details ?? null,
  };
  const deps = { store, sendEmail: async (to, subject, html) => { sent.push({ to, subject, html }); return true; }, notifySecret: "s3cret", sameSecret: async (e, p) => p === `Bearer ${e}` };
  return { deps, seen, sent };
}
const call = (deps, method, path, { headers = {}, body } = {}) =>
  handleBookingApi(new Request("https://x.test/functions/v1/booking-api" + path, { method, headers: { "x-api-key": KEY, ...headers }, body: body ? JSON.stringify(body) : undefined }), deps);

test("a missing or malformed key is refused before the database is asked", async () => {
  const { deps, seen } = make();
  const r = await handleBookingApi(new Request("https://x.test/booking-api/v1/shop", { headers: { "x-api-key": "nope" } }), deps);
  assert.equal(r.status, 401);
  assert.equal(seen.hash, null);
});

test("the key is looked up by its hash, never the plain key", async () => {
  const { deps, seen } = make();
  await call(deps, "GET", "/v1/shop");
  assert.equal(seen.hash, await sha256Hex(KEY));
  assert.notEqual(seen.hash, KEY);
});

test("an unknown key is 401", async () => {
  const { deps } = make({ key: null });
  assert.equal((await call(deps, "GET", "/v1/shop")).status, 401);
});

test("origin check: listed website passes and is echoed, another is 403", async () => {
  const { deps } = make({ key: info({ allowed_origins: ["https://cafe.example"] }) });
  const ok = await call(deps, "GET", "/v1/shop", { headers: { origin: "https://cafe.example" } });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://cafe.example");
  assert.equal((await call(deps, "GET", "/v1/shop", { headers: { origin: "https://evil.example" } })).status, 403);
  assert.equal((await call(deps, "GET", "/v1/shop")).status, 403);
});

test("preflight answers 204 with CORS headers", async () => {
  const { deps } = make();
  const r = await handleBookingApi(new Request("https://x.test/booking-api/v1/bookings", { method: "OPTIONS", headers: { origin: "https://cafe.example" } }), deps);
  assert.equal(r.status, 204);
  assert.match(r.headers.get("access-control-allow-headers"), /x-api-key/);
});

test("slots validates the date and returns trimmed times", async () => {
  const { deps } = make();
  assert.equal((await call(deps, "GET", "/v1/slots?date=tomorrow")).status, 422);
  const r = await call(deps, "GET", "/v1/slots?date=2027-01-05");
  assert.deepEqual((await r.json()).slots, [{ time: "18:00", starts_at: "2027-01-05T18:00:00Z", seats_left: 4 }]);
});

test("slots are empty when the shop has bookings off", async () => {
  const { deps } = make({ key: info({ enabled: false }) });
  assert.deepEqual((await (await call(deps, "GET", "/v1/slots?date=2027-01-05")).json()).slots, []);
});

const good = { date: "2027-01-05", time: "18:00", party_size: 2, name: "Sam", email: "sam@example.com" };

test("booking: creates a request, returns a token once, stores only its hash, emails the guest", async () => {
  const { deps, seen, sent } = make();
  const r = await call(deps, "POST", "/v1/bookings", { body: good });
  assert.equal(r.status, 201);
  const out = await r.json();
  assert.match(out.token, /^[0-9a-f]{64}$/);
  assert.equal(seen.request.token_hash, await sha256Hex(out.token));
  assert.notEqual(seen.request.token_hash, out.token);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "sam@example.com");
  assert.ok(!sent[0].html.includes("Cafe <One>"), "shop name is escaped in the email");
});

test("booking: bad input is 422 and never reaches the database", async () => {
  const { deps, seen } = make();
  for (const body of [{ ...good, party_size: "2" }, { ...good, time: "6pm" }, { ...good, date: "05/01/2027" }, { ...good, name: 5 }, null]) {
    const r = await call(deps, "POST", "/v1/bookings", { body });
    assert.equal(r.status, 422);
  }
  assert.equal(seen.request, null);
});

test("booking: database rules become friendly errors with the right status", async () => {
  for (const [code, status] of [["slot_full", 409], ["party_too_big", 422], ["shop_closed", 422], ["rate_limited", 429], ["invalid_email", 422]]) {
    const { deps } = make({ request: () => { throw new Error(code); } });
    const r = await call(deps, "POST", "/v1/bookings", { body: good, headers: { origin: "https://cafe.example" } });
    assert.equal(r.status, status);
    assert.equal((await r.json()).error.code, code);
    assert.equal(r.headers.get("access-control-allow-origin"), "https://cafe.example", "errors stay readable by the website");
  }
});

test("an unexpected database error is a plain 500 with no detail leaked", async () => {
  const { deps } = make({ request: () => { throw new Error('relation "x" does not exist'); } });
  const r = await call(deps, "POST", "/v1/bookings", { body: good });
  assert.equal(r.status, 500);
  assert.ok(!JSON.stringify(await r.json()).includes("relation"));
});

test("a failing email never fails the booking", async () => {
  const { deps } = make();
  deps.sendEmail = async () => { throw new Error("down"); };
  assert.equal((await call(deps, "POST", "/v1/bookings", { body: good })).status, 201);
});

test("reading or cancelling needs a well-formed token", async () => {
  const { deps } = make();
  assert.equal((await call(deps, "GET", `/v1/bookings/${BID}`)).status, 404);
  assert.equal((await call(deps, "DELETE", `/v1/bookings/${BID}`, { headers: { "x-booking-token": "short" } })).status, 404);
  assert.equal((await call(deps, "DELETE", `/v1/bookings/${BID}`, { headers: { "x-booking-token": "b".repeat(64) } })).status, 200);
});

test("internal notify: wrong secret is 403; stale event sends nothing; right one emails", async () => {
  const details = { guest_name: "Sam", guest_email: "sam@example.com", starts_at: "2027-01-05T18:00:00Z", party_size: 1, status: "confirmed", shop_name: "Cafe" };
  const { deps, sent } = make({ details });
  const post = (secret, event) => handleBookingApi(new Request("https://x.test/booking-api/internal/notify", { method: "POST", headers: { "x-shop-request-secret": secret }, body: JSON.stringify({ booking_id: BID, event }) }), deps);
  assert.equal((await post("wrong", "confirmed")).status, 403);
  assert.equal((await (await post("s3cret", "declined")).json()).sent, false);
  assert.equal(sent.length, 0);
  assert.equal((await (await post("s3cret", "confirmed")).json()).sent, true);
  assert.match(sent[0].subject, /confirmed/);
});
