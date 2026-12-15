import { secretKey } from "../_shared/supabase-keys.ts";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { sendPendingPushes } from "../_shared/push.ts";
import { supabasePushStore } from "../_shared/push-store.ts";
import { sameSecret } from "../_shared/whatsapp-dispatch.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://www.the-loyalty-loop.com",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "method not allowed" }), { status: 405, headers: jsonHeaders });

  try {
    const authHeader = req.headers.get("Authorization");

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey());
    const requestSecret = req.headers.get('x-shop-request-secret');
    if (requestSecret) {
      if (!await sameSecret(Deno.env.get('SHOP_REQUEST_NOTIFY_SECRET'), `Bearer ${requestSecret}`)) {
        return Response.json({error:'forbidden'},{status:403,headers:jsonHeaders});
      }
      const input=await req.json();
      // Review prompt from the sweep_review_prompts job: send exactly that row, once.
      if(typeof input.review_prompt_id==='string'){
        const {data:row,error:rowError}=await admin.from('notifications').select('id,kind,title,body,business_id,user_id')
          .eq('id',input.review_prompt_id).eq('kind','review_prompt').is('push_sent_at',null).maybeSingle();
        if(rowError) throw Error('review prompt lookup failed');
        if(!row||!row.business_id) return Response.json({skipped:true},{headers:jsonHeaders});
        const store=supabasePushStore(admin);
        store.pending=async()=>[{id:row.id,kind:row.kind,title:row.title,body:row.body,businessId:row.business_id}];
        const result=await sendPendingPushes(store,fetch,row.user_id,row.business_id);
        return Response.json(result,{headers:jsonHeaders});
      }
      // Table booking notice from public.table_booking_push: send exactly that row, once.
      if(typeof input.booking_notification_id==='string'){
        const {data:row,error:rowError}=await admin.from('notifications').select('id,kind,title,body,business_id,user_id')
          .eq('id',input.booking_notification_id).eq('kind','system').like('link','table_booking:%').is('push_sent_at',null).maybeSingle();
        if(rowError) throw Error('booking notice lookup failed');
        if(!row||!row.business_id) return Response.json({skipped:true},{headers:jsonHeaders});
        const store=supabasePushStore(admin);
        store.pending=async()=>[{id:row.id,kind:row.kind,title:row.title,body:row.body,businessId:row.business_id}];
        const result=await sendPendingPushes(store,fetch,row.user_id,row.business_id);
        return Response.json(result,{headers:jsonHeaders});
      }
      if(typeof input.notification_id!=='string') return Response.json({error:'notification_id required'},{status:400,headers:jsonHeaders});
      const {data:item,error:claimError}=await admin.rpc('claim_shop_request_push',{p_notification_id:input.notification_id});
      if(claimError) throw Error('push claim failed');
      if(!item)return Response.json({skipped:true},{headers:jsonHeaders});
      const store=supabasePushStore(admin);
      // Exact persisted join notification, never another notification at this shop.
      store.pending=async()=>[{id:item.id,kind:item.kind,title:item.title,body:item.body,businessId:item.business_id}];
      const result=await sendPendingPushes(store,fetch,item.user_id,item.business_id);
      return Response.json(result,{headers:jsonHeaders});
    }
    // Signed-in callers only from here on. The shop-request service path above needs no
    // Authorization header (it sends the secret key on `apikey`).
    if (!authHeader) return new Response(JSON.stringify({ error: "missing authorization" }), { status: 401, headers: jsonHeaders });
    const { data: { user }, error: authError } = await admin.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authError || !user) return new Response(JSON.stringify({ error: "not authenticated" }), { status: 401, headers: jsonHeaders });

    const body = await req.json().catch(() => ({}));
    const recipientId = typeof body.user_id === "string" ? body.user_id : "";
    const businessId = typeof body.business_id === "string" ? body.business_id : "";
    if (!recipientId || !businessId) return new Response(JSON.stringify({ error: "user_id and business_id are required" }), { status: 400, headers: jsonHeaders });

    const [{ data: business }, { data: staff }] = await Promise.all([
      admin.from("businesses").select("owner_id").eq("id", businessId).single(),
      admin.from("staff_members").select("id,can_scan_stamps,can_redeem_rewards").eq("business_id", businessId).eq("user_id", user.id).eq("status", "active").or("can_scan_stamps.eq.true,can_redeem_rewards.eq.true").maybeSingle(),
    ]);
    if (!business || (business.owner_id !== user.id && !staff)) {
      return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: jsonHeaders });
    }

    // Sends every recent unsent notification for this customer at this shop
    // (e.g. a reward and a progress update from one purchase), not just the latest.
    const result = await sendPendingPushes(supabasePushStore(admin), fetch, recipientId, businessId);
    return new Response(JSON.stringify({ ...result, sent: result.sent > 0, sentCount: result.sent }), { headers: jsonHeaders });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: "internal error" }), { status: 500, headers: jsonHeaders });
  }
});
