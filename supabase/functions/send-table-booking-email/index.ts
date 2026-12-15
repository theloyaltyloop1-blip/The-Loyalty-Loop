import { secretKey } from "../_shared/supabase-keys.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { sameSecret } from "../_shared/whatsapp-dispatch.ts";
import { isDemoAddress } from "../_shared/demo.ts";

// Called by the database trigger on public.table_bookings with the shared
// secret. Emails the shopper about their own booking only.
const json = { "Content-Type": "application/json" };

const COPY: Record<string, { subject: (shop: string) => string; headline: string; line: (shop: string) => string; colour: string }> = {
  requested: { subject: (s) => `We've sent your table request to ${s}`, headline: "Request received", line: (s) => `${s} hasn't answered yet. We'll email you as soon as they accept or decline. You can also see the status on your Home screen.`, colour: "#F2B544" },
  confirmed: { subject: (s) => `Your table at ${s} is confirmed`, headline: "You're booked in", line: (s) => `${s} has accepted your table. Show your normal Loyalty Loop QR when you arrive and they'll see your booking.`, colour: "#4F6438" },
  declined: { subject: (s) => `${s} couldn't take your table request`, headline: "Not available", line: (s) => `Sorry, ${s} can't offer that table. Try another time in the app.`, colour: "#C06E28" },
  cancelled: { subject: (s) => `Your table at ${s} is cancelled`, headline: "Booking cancelled", line: () => "This booking has been cancelled. You can book again any time in the app.", colour: "#8A7E72" },
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method not allowed" }), { status: 405, headers: json });
  try {
    const provided = req.headers.get("x-shop-request-secret");
    if (!provided || !await sameSecret(Deno.env.get("SHOP_REQUEST_NOTIFY_SECRET"), `Bearer ${provided}`)) {
      return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: json });
    }
    const { booking_id, event } = await req.json();
    const copy = COPY[event as string];
    if (typeof booking_id !== "string" || !copy) return new Response(JSON.stringify({ skipped: true }), { headers: json });

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey());
    const { data: booking } = await admin.from("table_bookings").select("user_id,business_id,starts_at,party_size,note,status").eq("id", booking_id).maybeSingle();
    if (!booking) return new Response(JSON.stringify({ skipped: true }), { headers: json });
    // The email must describe what is true now (a quick accept then cancel).
    if (event !== "requested" && booking.status !== event) return new Response(JSON.stringify({ skipped: true }), { headers: json });
    const [{ data: business }, { data: profile }] = await Promise.all([
      admin.from("businesses").select("name").eq("id", booking.business_id).single(),
      admin.from("profiles").select("email,first_name").eq("id", booking.user_id).single(),
    ]);
    if (!business || !profile?.email || isDemoAddress(profile.email)) return new Response(JSON.stringify({ sent: false }), { headers: json });
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return new Response(JSON.stringify({ sent: false, reason: "Email not configured" }), { headers: json });

    const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(booking.starts_at));
    const shop = esc(business.name);
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${esc(copy.headline)}</title></head><body style="margin:0;padding:0;background-color:#F8EAD0;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#333333;"><table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F8EAD0;padding:40px 20px;"><tr><td align="center"><table border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;background-color:#FFFFFF;border-radius:16px;border:1px solid #E2D1B8;overflow:hidden;"><tr><td style="background-color:${copy.colour};height:6px;"></td></tr><tr><td align="center" style="padding:32px 40px 8px 40px;"><img src="https://www.the-loyalty-loop.com/logo-for-emails" alt="The Loyalty Loop" width="140" style="display:block;width:140px;height:auto;"></td></tr><tr><td style="padding:16px 40px 8px 40px;"><h1 style="color:#4F6438;font-size:24px;margin:0 0 12px 0;">${esc(copy.headline)}, ${esc(profile.first_name ?? "there")}</h1><p style="color:#665C54;font-size:16px;line-height:1.6;margin:0 0 20px 0;">${esc(copy.line(business.name))}</p><table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#F8EAD0;border-radius:12px;border:1px solid #E2D1B8;"><tr><td style="padding:16px 20px;font-size:15px;line-height:1.7;color:#333333;"><strong>${shop}</strong><br>${esc(when)}<br>Table for ${booking.party_size}${booking.note ? `<br>Your note: ${esc(booking.note)}` : ""}</td></tr></table></td></tr><tr><td style="padding:20px 40px 32px 40px;font-size:13px;color:#8A7E72;line-height:1.5;">You got this email because you asked for a table through The Loyalty Loop app.</td></tr></table></td></tr></table></body></html>`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: [Deno.env.get("RESEND_FROM_EMAIL")].find((v) => v && !v.includes("resend.dev")) ?? "The Loyalty Loop <hello@the-loyalty-loop.com>",
        to: [profile.email],
        subject: copy.subject(business.name),
        html,
      }),
    });
    if (!res.ok) throw new Error("Email provider rejected the message");
    return new Response(JSON.stringify({ sent: true }), { headers: json });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Email failed" }), { status: 400, headers: json });
  }
});

function esc(v: string) {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
