import { isServiceCaller } from "../_shared/supabase-keys.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { CardLinkError, sweepPendingDeletes, sweepOrphanCards } from "../_shared/fidel-cards.ts";
import { adminClient, cardDb } from "../_shared/fidel-card-http.ts";

// Retries Fidel deletion for unlinked cards. Service role only: called by a
// scheduled job, never by the app.
Deno.serve(async (request) => {
  // Accepts any secret key on `apikey` (new) or the legacy service_role key as Bearer.
  if (request.method !== "POST" || !isServiceCaller(request)) {
    return new Response(JSON.stringify({ error: "forbidden" }), { status: 403 });
  }
  try {
    const admin = adminClient();
    const result = await sweepPendingDeletes({ env: (name) => Deno.env.get(name), db: cardDb(admin), fetch });
    const orphans = await sweepOrphanCards({ env: (name) => Deno.env.get(name), db: cardDb(admin), fetch });
    return new Response(JSON.stringify({ ...result, orphans }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    const code = error instanceof CardLinkError ? error.code : "server_error";
    console.error("fidel-card-delete-sweep failed", code);
    return new Response(JSON.stringify({ error: code }), { status: 500 });
  }
});
