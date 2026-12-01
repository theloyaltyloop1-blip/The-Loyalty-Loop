import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { deleteShopAndFiles, removeFiles } from "../delete-business/cleanup.ts";

// Demo Mode reset (migration 20261201150000_demo_mode.sql). Admin only.
//   { action: "reset" } -> deletes every demo shop (businesses.is_demo) and every
//   demo account (demo_accounts, address @demo.invalid), with their files.
// Real shops and real accounts are never touched: demo_purge_shop and
// demo_purge_account refuse anything that is not demo, and this function only
// ever reads ids from is_demo / demo_accounts.
// Switching demo mode on or off is the admin_set_demo_mode RPC, not this function.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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

Deno.serve(async (req: Request) => {
  const cors = corsFor(req);
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
    if (userErr || !userData?.user) return reply({ error: "Not signed in" }, 401);
    const { data: isAdmin } = await admin.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
    if (isAdmin !== true) return reply({ error: "Admins only" }, 403);

    const body = await req.json().catch(() => ({})) as { action?: string };
    if (body.action !== "reset") return reply({ error: "Unknown action" }, 400);

    const failures: string[] = [];
    const leftovers: string[] = [];

    // 1. Demo shops, with their logos, covers and gallery files.
    const { data: shops, error: shopsErr } = await admin.from("businesses").select("id").eq("is_demo", true);
    if (shopsErr) throw shopsErr;
    let shopsDeleted = 0;
    for (const shop of shops ?? []) {
      try {
        leftovers.push(...await deleteShopAndFiles(admin.storage, shop.id, null, async () => {
          const { error } = await admin.rpc("demo_purge_shop", { _business_id: shop.id });
          if (error) throw error;
        }));
        shopsDeleted++;
      } catch (e) {
        failures.push(`shop ${shop.id}: ${e instanceof Error ? e.message : (e as { message?: string })?.message ?? "failed"}`);
      }
    }

    // 2. Demo accounts (same clean-up as delete-my-account, then the login itself).
    const { data: accounts, error: accErr } = await admin.from("demo_accounts").select("user_id");
    if (accErr) throw accErr;
    let accountsDeleted = 0;
    for (const { user_id } of accounts ?? []) {
      try {
        const { data: files, error: filesErr } = await admin.rpc("list_storage_objects_by_owner", { p_owner: user_id });
        if (filesErr) throw filesErr;
        const byBucket: Record<string, string[]> = {};
        for (const f of (files ?? []) as { bucket_id: string; name: string }[]) (byBucket[f.bucket_id] ??= []).push(f.name);
        const left = await removeFiles(admin.storage, byBucket);
        if (left.length) throw new Error(`could not remove ${left.length} file(s)`);
        const { error: purgeErr } = await admin.rpc("demo_purge_account", { _user_id: user_id });
        if (purgeErr) throw purgeErr;
        const { error: delErr } = await admin.auth.admin.deleteUser(user_id);
        if (delErr) throw delErr;
        accountsDeleted++;
      } catch (e) {
        failures.push(`account ${user_id}: ${e instanceof Error ? e.message : (e as { message?: string })?.message ?? "failed"}`);
      }
    }

    await admin.from("platform_audit_log").insert({
      actor_id: userData.user.id, action: "demo_reset", target_type: "platform", target_id: null,
      detail: { shops_deleted: shopsDeleted, accounts_deleted: accountsDeleted, failures: failures.length },
    });
    if (leftovers.length) console.error(JSON.stringify({ fn: "demo-mode-admin", file_leftovers: leftovers.length }));
    return reply({ shops_deleted: shopsDeleted, accounts_deleted: accountsDeleted, failures, file_leftovers: leftovers.length });
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : (e as { message?: string })?.message ?? "Reset failed" }, 500);
  }
});
