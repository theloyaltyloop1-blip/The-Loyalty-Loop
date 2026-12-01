import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { demoAddressFor, ipKey } from "../_shared/demo.ts";

// Demo Mode sign-up and sign-in with no email code (migration 20261201150000_demo_mode.sql).
// Works ONLY while the admin switch is on and not expired (demo_mode_active()).
//   { action: "signup", email, password, first_name?, last_name?, intent: "consumer" | "business_owner" }
//   { action: "signin", email, password }
// Reply: { session: { access_token, refresh_token } } or { error, code }.
//
// The typed address is never stored or emailed. The account gets a made-up
// address at @demo.invalid derived from it (demoAddressFor), so a real person's
// address can never be taken, and every email function skips @demo.invalid.
// Signing in through here only ever reaches @demo.invalid accounts, so it
// cannot be used to guess real passwords. Rate limits: demo_auth_allow.
// Deployed with verify_jwt = false: the caller has no account yet.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": LOCAL_ORIGIN.test(origin) ? origin : "https://www.the-loyalty-loop.com",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const PLAIN_EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[^\s@<>()[\]\\,;:"]{1,190}\.[a-z0-9-]{2,24}$/i;
const shortText = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

    // Off, expired or unreadable all mean off.
    const { data: active, error: activeErr } = await admin.rpc("demo_mode_active");
    if (activeErr || active !== true) {
      return reply({ code: "demo_off", error: "Demo mode is off. Sign up the usual way." }, 403);
    }

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const action = body.action === "signup" || body.action === "signin" ? body.action : null;
    const typed = typeof body.email === "string" ? body.email.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!action) return reply({ code: "bad_request", error: "Unknown action." }, 400);
    if (typed.length > 254 || !PLAIN_EMAIL.test(typed)) return reply({ code: "bad_email", error: "Enter an email address, for example name@shop.com." }, 400);
    if (password.length < 6 || password.length > 72) return reply({ code: "bad_password", error: "Use a password of 6 to 72 characters." }, 400);

    const allowed = await admin.rpc("demo_auth_allow", { _ip_hash: await ipKey(req, SERVICE_ROLE_KEY), _kind: action });
    if (allowed.error) throw allowed.error;
    if (allowed.data !== true) return reply({ code: "rate_limited", error: "Too many demo accounts from here. Wait a few minutes and try again." }, 429);

    const email = await demoAddressFor(typed);

    if (action === "signup") {
      const intent = body.intent === "business_owner" ? "business_owner" : "consumer";
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true, // the whole point: no code. No email is sent by createUser.
        user_metadata: {
          first_name: shortText(body.first_name, 60) || null,
          last_name: shortText(body.last_name, 60) || null,
          intent,
          legal_accepted: true,
          demo: true,
        },
      });
      if (createErr || !created?.user) {
        // Same typed address again: treat it as signing in (the password decides).
        const message = createErr?.message ?? "";
        if (/password/i.test(message)) return reply({ code: "weak_password", error: "Choose a stronger password: at least 8 characters, mixing letters and numbers." }, 400);
        if (!/already|registered|exists/i.test(message)) throw createErr ?? new Error("Could not create the account");
      } else {
        const { error: markErr } = await admin.from("demo_accounts")
          .insert({ user_id: created.user.id, kind: intent === "business_owner" ? "owner" : "shopper" });
        if (markErr) {
          // Never leave an account that is not marked demo.
          await admin.auth.admin.deleteUser(created.user.id);
          throw markErr;
        }
      }
    }

    const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: signedIn, error: signInErr } = await anon.auth.signInWithPassword({ email, password });
    if (signInErr || !signedIn?.session) {
      return reply({ code: "wrong_password", error: action === "signup"
        ? "There is already a demo account with that email and a different password."
        : "That email and password don't match a demo account." }, 401);
    }
    // Defence in depth: only ever hand back a session for a marked demo account.
    const { data: marked } = await admin.from("demo_accounts").select("user_id").eq("user_id", signedIn.session.user.id).maybeSingle();
    if (!marked) return reply({ code: "not_demo", error: "That is not a demo account." }, 403);

    return reply({ session: { access_token: signedIn.session.access_token, refresh_token: signedIn.session.refresh_token } });
  } catch (e) {
    console.error(JSON.stringify({ fn: "demo-auth", error: e instanceof Error ? e.message.slice(0, 200) : "unknown" }));
    return reply({ code: "failed", error: "Something went wrong. Try again, or sign up the usual way." }, 500);
  }
});
