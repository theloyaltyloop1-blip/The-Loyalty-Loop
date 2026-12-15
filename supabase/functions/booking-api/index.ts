import { secretKey } from "../_shared/supabase-keys.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { sameSecret } from "../_shared/whatsapp-dispatch.ts";
import { handleBookingApi, type Store } from "../_shared/booking-api-core.ts";

// Public website booking API. verify_jwt is off (see config.toml): callers are
// restaurants' websites, authenticated by the shop's own API key, which this
// function checks against a stored hash. Database access is through service-role
// only functions (api_*), never direct table reads.
const admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), { auth: { persistSession: false } });

function must<T>(result: { data: T | null; error: { message: string } | null }): T | null {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

const store: Store = {
  async key(hash) {
    const rows = must(await admin.rpc("api_booking_key", { _key_hash: hash })) as Awaited<ReturnType<Store["key"]>>[] | null;
    return rows?.[0] ?? null;
  },
  async slots(businessId, date) {
    return (must(await admin.rpc("api_table_slots", { _business_id: businessId, _local_date: date })) ?? []) as Awaited<ReturnType<Store["slots"]>>;
  },
  async request(i) {
    const row = must(await admin.rpc("api_request_table", {
      _business_id: i.business_id, _local_date: i.date, _local_time: i.time, _party_size: i.party_size,
      _name: i.name, _email: i.email, _phone: i.phone, _note: i.note, _token_hash: i.token_hash,
    }));
    return row as Awaited<ReturnType<Store["request"]>>;
  },
  async get(businessId, id, tokenHash) {
    const rows = must(await admin.rpc("api_get_booking", { _business_id: businessId, _booking_id: id, _token_hash: tokenHash })) as Awaited<ReturnType<Store["get"]>>[] | null;
    return rows?.[0] ?? null;
  },
  async cancel(businessId, id, tokenHash) {
    return must(await admin.rpc("api_cancel_table_booking", { _business_id: businessId, _booking_id: id, _token_hash: tokenHash })) as { status: string };
  },
  async emailDetails(id) {
    const rows = must(await admin.rpc("api_booking_email_details", { _booking_id: id })) as Awaited<ReturnType<Store["emailDetails"]>>[] | null;
    return rows?.[0] ?? null;
  },
};

async function sendEmail(to: string, subject: string, html: string): Promise<boolean> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return false;
  const from = [Deno.env.get("RESEND_FROM_EMAIL")].find((v) => v && !v.includes("resend.dev")) ?? "The Loyalty Loop <hello@the-loyalty-loop.com>";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  return response.ok;
}

Deno.serve((req) =>
  handleBookingApi(req, { store, sendEmail, notifySecret: Deno.env.get("SHOP_REQUEST_NOTIFY_SECRET"), sameSecret })
);
