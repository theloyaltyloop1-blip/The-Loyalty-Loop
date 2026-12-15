// Website table-booking API: request handling with no Supabase or Deno imports,
// so it can be tested in Node. booking-api/index.ts supplies the real store.
//
// Routes (all under /functions/v1/booking-api):
//   GET    /v1/shop                 the shop's name and booking rules
//   GET    /v1/slots?date=YYYY-MM-DD  open times that day with seats left
//   POST   /v1/bookings             ask for a table (guest name and email)
//   GET    /v1/bookings/:id         status; header x-booking-token
//   DELETE /v1/bookings/:id         cancel;  header x-booking-token
//   POST   /internal/notify         database -> guest email (shared secret)
// Every /v1 call carries the shop's key in the x-api-key header.

export type KeyInfo = {
  key_id: string;
  business_id: string;
  allowed_origins: string[];
  shop_name: string;
  enabled: boolean;
  max_party_size: number;
  booking_window_days: number;
  slot_minutes: number;
  cancel_cutoff_hours: number;
};
export type Slot = { slot_time: string; starts_at: string; covers_left: number };
export type BookingRow = { id: string; starts_at: string; party_size: number; status: string; shop_name: string; cancel_cutoff_hours: number };
export type EmailDetails = { guest_name: string; guest_email: string; starts_at: string; party_size: number; status: string; shop_name: string };
export type NewBooking = {
  business_id: string; date: string; time: string; party_size: number;
  name: string; email: string; phone: string | null; note: string | null; token_hash: string;
};
export type Store = {
  key(hash: string): Promise<KeyInfo | null>;
  slots(businessId: string, date: string): Promise<Slot[]>;
  request(input: NewBooking): Promise<{ booking_id: string; starts_at: string; status: string }>;
  get(businessId: string, id: string, tokenHash: string): Promise<BookingRow | null>;
  cancel(businessId: string, id: string, tokenHash: string): Promise<{ status: string }>;
  emailDetails(id: string): Promise<EmailDetails | null>;
};
export type Deps = {
  store: Store;
  /** Sends one email; returns false when email is not configured or the provider refused. */
  sendEmail(to: string, subject: string, html: string): Promise<boolean>;
  notifySecret: string | undefined;
  sameSecret(expected: string | undefined, provided: string | null): Promise<boolean>;
};

const ERRORS: Record<string, [number, string]> = {
  bookings_off: [409, "This restaurant is not taking online table requests right now."],
  shop_not_found: [404, "We could not find that restaurant."],
  party_too_big: [422, "That party is bigger than they can take online. Please call them."],
  outside_window: [422, "That day is outside the dates they take bookings for."],
  shop_closed: [422, "They are closed at that time."],
  slot_in_past: [422, "That time has already passed."],
  slot_full: [409, "That time is full. Please pick another."],
  already_requested: [409, "You already have a request for that time."],
  too_many_requests: [429, "You already have several open requests here. Please wait for an answer."],
  rate_limited: [429, "Lots of requests right now. Please try again in a few minutes."],
  invalid_name: [422, "Please enter your name."],
  invalid_email: [422, "Please enter a valid email address."],
  invalid_phone: [422, "Please enter a valid phone number, or leave it empty."],
  note_too_long: [422, "Please keep the note under 300 characters."],
  invalid_arguments: [422, "Something in the request was missing or wrong."],
  not_found: [404, "We could not find that booking."],
  too_late: [409, "It is too late to cancel online. Please call the restaurant."],
};

const JSON_TYPE = { "Content-Type": "application/json" };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function newToken(): string {
  return crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

function londonText(iso: string): string {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Europe/London" }).format(d).toLowerCase().replace(" ", "");
  return `${date} at ${time}`;
}

function errorCode(e: unknown): string {
  const message = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "";
  return message.trim();
}

export function emailFor(event: string, d: EmailDetails): { subject: string; html: string } | null {
  const when = londonText(d.starts_at);
  const shop = escapeHtml(d.shop_name);
  const name = escapeHtml(d.guest_name);
  const party = `${d.party_size} ${d.party_size === 1 ? "person" : "people"}`;
  const lines: Record<string, [string, string]> = {
    requested: [`We have your table request at ${d.shop_name}`, `Thanks, ${name}. ${shop} has your request for ${party}, ${when}. It is not confirmed yet. They will email you as soon as they answer.`],
    confirmed: [`Your table at ${d.shop_name} is confirmed`, `Good news, ${name}. ${shop} has confirmed your table for ${party}, ${when}. See you then!`],
    declined: [`${d.shop_name} cannot take your table`, `Sorry, ${name}. ${shop} cannot take your table for ${party}, ${when}. Please try another time, or call them.`],
    cancelled: [`Your table at ${d.shop_name} was cancelled`, `Hi ${name}. ${shop} had to cancel your table for ${party}, ${when}. Please get in touch with them if you would like another time.`],
  };
  const row = lines[event];
  if (!row) return null;
  const html = `<!DOCTYPE html><html lang="en"><body style="margin:0;padding:24px;background:#F8EAD0;font-family:Helvetica,Arial,sans-serif;color:#333"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;border:1px solid #E2D1B8;overflow:hidden"><div style="background:#4F6438;height:6px"></div><div style="padding:28px 32px"><h1 style="font-family:Georgia,serif;font-weight:normal;color:#4F6438;font-size:24px;margin:0 0 14px">${escapeHtml(row[0])}</h1><p style="font-size:16px;line-height:1.6;color:#665C54;margin:0">${row[1]}</p></div></div><p style="text-align:center;font-size:12px;color:#8A7E72;margin-top:16px">Sent for ${shop} by The Loyalty Loop table booking.</p></body></html>`;
  return { subject: row[0], html };
}

export async function handleBookingApi(req: Request, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  const at = url.pathname.indexOf("/booking-api");
  const route = (at >= 0 ? url.pathname.slice(at + "/booking-api".length) : url.pathname).replace(/\/+$/, "") || "/";
  const origin = req.headers.get("origin");

  const base = {
    "Access-Control-Allow-Headers": "content-type, x-api-key, x-booking-token",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
  };
  // The preflight carries no key, so it cannot know the shop's allowed websites; the real
  // call below checks them. Keys only ever work from the websites the owner listed.
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...base, "Access-Control-Allow-Origin": origin ?? "*", Vary: "Origin" } });

  const send = (status: number, body: unknown, allowOrigin?: string | null): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...JSON_TYPE, ...base, "Cache-Control": "no-store", ...(allowOrigin ? { "Access-Control-Allow-Origin": allowOrigin, Vary: "Origin" } : {}) },
    });
  const fail = (code: string, allowOrigin?: string | null): Response => {
    const [status, message] = ERRORS[code] ?? [500, "Something went wrong. Please try again."];
    return send(status, { error: { code: ERRORS[code] ? code : "server_error", message } }, allowOrigin);
  };

  let allow: string | null = null;
  try {
    // Database -> guest email.
    if (route === "/internal/notify") {
      if (req.method !== "POST") return send(405, { error: { code: "method_not_allowed", message: "Use POST." } });
      if (!await deps.sameSecret(deps.notifySecret, `Bearer ${req.headers.get("x-shop-request-secret") ?? ""}`)) {
        return send(403, { error: { code: "forbidden", message: "Not allowed." } });
      }
      const input = await req.json().catch(() => null) as { booking_id?: unknown; event?: unknown } | null;
      if (!input || typeof input.booking_id !== "string" || typeof input.event !== "string") return fail("invalid_arguments");
      const details = await deps.store.emailDetails(input.booking_id);
      // Only send for the status the booking is in now, so a stale call cannot mislead the guest.
      if (!details || details.status !== input.event) return send(200, { sent: false });
      const mail = emailFor(input.event, details);
      if (!mail) return send(200, { sent: false });
      return send(200, { sent: await deps.sendEmail(details.guest_email, mail.subject, mail.html) });
    }

    if (!route.startsWith("/v1/")) return send(404, { error: { code: "not_found", message: "Unknown address." } });

    const apiKey = req.headers.get("x-api-key") ?? "";
    if (!/^llb_[0-9a-f]{64}$/.test(apiKey)) return send(401, { error: { code: "invalid_key", message: "Missing or invalid API key." } });
    const info = await deps.store.key(await sha256Hex(apiKey));
    if (!info) return send(401, { error: { code: "invalid_key", message: "Missing or invalid API key." } });
    if (info.allowed_origins.length > 0 && (!origin || !info.allowed_origins.includes(origin.toLowerCase()))) {
      return send(403, { error: { code: "origin_not_allowed", message: "This key is not allowed on this website." } });
    }
    allow = origin ?? null;

    if (route === "/v1/shop" && req.method === "GET") {
      return send(200, {
        name: info.shop_name,
        bookings_open: info.enabled,
        max_party_size: info.max_party_size,
        booking_window_days: info.booking_window_days,
        slot_minutes: info.slot_minutes,
        cancel_cutoff_hours: info.cancel_cutoff_hours,
      }, allow);
    }

    if (route === "/v1/slots" && req.method === "GET") {
      const date = url.searchParams.get("date") ?? "";
      if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date))) return fail("invalid_arguments", allow);
      const slots = info.enabled ? await deps.store.slots(info.business_id, date) : [];
      return send(200, {
        date,
        slots: slots.map((s) => ({ time: s.slot_time.slice(0, 5), starts_at: s.starts_at, seats_left: s.covers_left })),
      }, allow);
    }

    if (route === "/v1/bookings" && req.method === "POST") {
      const body = await req.json().catch(() => null) as Record<string, unknown> | null;
      if (!body || typeof body !== "object") return fail("invalid_arguments", allow);
      const { date, time, party_size: party, name, email, phone, note } = body;
      if (typeof date !== "string" || !DATE_RE.test(date) || typeof time !== "string" || !TIME_RE.test(time)
          || typeof party !== "number" || !Number.isInteger(party)
          || typeof name !== "string" || typeof email !== "string"
          || (phone != null && typeof phone !== "string") || (note != null && typeof note !== "string")) {
        return fail("invalid_arguments", allow);
      }
      const token = newToken();
      const made = await deps.store.request({
        business_id: info.business_id, date, time, party_size: party, name, email,
        phone: (phone as string | null | undefined) ?? null, note: (note as string | null | undefined) ?? null,
        token_hash: await sha256Hex(token),
      });
      // "We got your request" email. A failure to send never fails the booking.
      const mail = emailFor("requested", { guest_name: name.trim(), guest_email: email.trim(), starts_at: made.starts_at, party_size: party, status: "requested", shop_name: info.shop_name });
      if (mail) await deps.sendEmail(email.trim(), mail.subject, mail.html).catch(() => false);
      return send(201, { id: made.booking_id, token, status: made.status, starts_at: made.starts_at }, allow);
    }

    const one = /^\/v1\/bookings\/([0-9a-f-]{36})$/.exec(route);
    if (one && (req.method === "GET" || req.method === "DELETE")) {
      const token = req.headers.get("x-booking-token") ?? "";
      if (!/^[0-9a-f]{64}$/.test(token)) return fail("not_found", allow);
      const hash = await sha256Hex(token);
      if (req.method === "GET") {
        const row = await deps.store.get(info.business_id, one[1], hash);
        if (!row) return fail("not_found", allow);
        return send(200, { id: row.id, status: row.status, starts_at: row.starts_at, party_size: row.party_size, shop_name: row.shop_name, cancel_cutoff_hours: row.cancel_cutoff_hours }, allow);
      }
      return send(200, await deps.store.cancel(info.business_id, one[1], hash), allow);
    }

    return send(404, { error: { code: "not_found", message: "Unknown address." } }, allow);
  } catch (e) {
    const code = errorCode(e);
    if (ERRORS[code]) return fail(code, allow);
    return fail("server_error", allow);
  }
}
