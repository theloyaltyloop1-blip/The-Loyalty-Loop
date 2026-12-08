// Class reminders and cancellation notices (free class booking, stage 1).
// NOT deployed. Two ways in, both end in the existing push sender:
//
//  1. The scheduler (pg_cron, every 10 minutes): header x-class-reminders-secret =
//     Vault 'class_reminders_secret', body {"mode":"scheduled"}. Claims every booking
//     that is due a reminder (claim_due_class_reminders, once per booking), which
//     writes one notification row each, then pushes them.
//  2. A signed-in shop owner right after cancelling classes in the Business app:
//     body {"mode":"cancelled","class_ids":[...]}. cancel_class already wrote the
//     notice rows; this pushes them. The caller must own the shop of every class.
//
// Pushing uses sendPendingPushes, the same code as send-user-push, so opt-outs,
// missing devices and Expo errors behave exactly as for stamps.
import { secretKey } from "../_shared/supabase-keys.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { sendPendingPushes } from "../_shared/push.ts";
import { supabasePushStore } from "../_shared/push-store.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://www.the-loyalty-loop.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-class-reminders-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type Admin = ReturnType<typeof createClient>;
type Pair = { user_id: string; business_id: string };

async function pushAll(admin: Admin, pairs: Pair[]) {
  const store = supabasePushStore(admin);
  let sent = 0;
  let failed = 0;
  const seen = new Set<string>();
  for (const p of pairs) {
    const key = `${p.user_id}:${p.business_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const result = await sendPendingPushes(store, fetch, p.user_id, p.business_id);
      sent += result.sent;
    } catch (error) {
      failed += 1;
      console.error("class push failed", error); // the row stays unsent and is retried on the next run
    }
  }
  return { people: seen.size, sent, failed };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "method not allowed" }, 405);

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey());
    const body = await req.json().catch(() => ({}));

    const cronSecret = req.headers.get("x-class-reminders-secret") ?? "";
    if (cronSecret) {
      const { data: ok } = await admin.rpc("class_reminders_secret_ok", { _secret: cronSecret });
      if (ok !== true || body.mode !== "scheduled") return reply({ error: "forbidden" }, 403);
      const { data, error } = await admin.rpc("claim_due_class_reminders");
      if (error) throw error;
      return reply(await pushAll(admin, (data ?? []) as Pair[]));
    }

    // A signed-in owner who has just cancelled classes.
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return reply({ error: "unauthorized" }, 401);
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) return reply({ error: "unauthorized" }, 401);
    if (body.mode !== "cancelled") return reply({ error: "bad request" }, 400);
    const classIds: string[] = Array.isArray(body.class_ids)
      ? body.class_ids.filter((id: unknown): id is string => typeof id === "string").slice(0, 60)
      : [];
    if (!classIds.length) return reply({ error: "class_ids required" }, 400);

    const { data: classes, error: classError } = await admin
      .from("shop_classes").select("id,business_id").in("id", classIds);
    if (classError) throw classError;
    const businessIds = [...new Set((classes ?? []).map((c) => c.business_id as string))];
    const { data: owned } = await admin
      .from("businesses").select("id").in("id", businessIds).eq("owner_id", userData.user.id);
    if (!classes?.length || (owned ?? []).length !== businessIds.length) return reply({ error: "forbidden" }, 403);

    // Shoppers the shop cancelled on in the last 30 minutes (the push window).
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: hit, error: hitError } = await admin
      .from("class_bookings").select("user_id,class_id")
      .in("class_id", classIds).eq("status", "cancelled").eq("cancelled_by", "shop").gte("cancelled_at", since);
    if (hitError) throw hitError;
    const businessOf = new Map(classes.map((c) => [c.id as string, c.business_id as string]));
    const pairs = (hit ?? []).map((h) => ({ user_id: h.user_id as string, business_id: businessOf.get(h.class_id as string)! }));
    return reply(await pushAll(admin, pairs));
  } catch (error) {
    console.error(error);
    return reply({ error: "internal error" }, 500);
  }
});
