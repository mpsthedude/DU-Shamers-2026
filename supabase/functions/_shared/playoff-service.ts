import {prediction} from '../playoff-board/predictions.js'
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { validEndpoint, validKey } from "../commissioner-push/validation.ts";
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);
const headers = {
  "Access-Control-Allow-Origin": "https://dushamers.com",
  "Access-Control-Allow-Headers": "authorization,apikey,content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (value: unknown, status = 200) =>
  Response.json(value, { headers, status });
// The function entry point fixes the tenant. Never take these values from a request.
export function registerPlayoffs(du:boolean,hunt=false){
const league=hunt?320168:du?290466:1907081848
const prefix=hunt?"hb_":du?'du_play_':'tl_'
const site=hunt?"https://dushamers.com/hunt-ball/":du?'https://dushamers.com/du-shamers/playoffs/':'https://dushamers.com/the-league/'
const memberCount=hunt?14:du?12:10
async function settings(){
 const read=()=>db.from(prefix+"sim_settings").select("invite,public_key,private_key").eq("singleton",true).maybeSingle()
 const {data,error}=await read()
 if(error)throw error
 if(data)return data
 const keys=webpush.generateVAPIDKeys()
 const result=await db.from(prefix+"sim_settings").insert({singleton:true,public_key:keys.publicKey,private_key:keys.privateKey})
 if(result.error&&result.error.code!=="23505")throw result.error
 const check=await read()
 if(!check.data)throw Error("settings unavailable")
 return check.data
}
async function notify(device: {
  endpoint: string;
  keys: { auth: string; p256dh: string };
},event="refresh") {
  const config=await settings()
  const request = webpush.generateRequestDetails(
    device,
    JSON.stringify({ event }),
    {
      TTL: 1800,
      vapidDetails: {
        subject: site,
        publicKey:config.public_key,
        privateKey: config.private_key,
      },
    },
  );
  const res = await fetch(device.endpoint, {
    method: "POST",
    headers: request.headers,
    body: request.body,
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if ([404, 410].includes(res.status))
    await db.from(prefix+"devices").delete().eq("endpoint", device.endpoint);
  if (!res.ok) throw Error("push rejected");
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({}, 405);
  try {
    const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    const body=await req.json()
 const {action,sub,board}=body
 const {invite:secret,public_key:publicKey}=await settings()
 const guest=du
   ? !!secret && secret.length>=32 && body.guest===secret
   : !token && ["read","list","submit"].includes(action)
 let publisher=false
 if(!guest){
 if (!token) return reply({}, 401);
    const {
      data: { user },
    } = await db.auth.getUser(token);
    if (!user?.email_confirmed_at) return reply({}, 401);
    const { data: member } = await db
      .from(prefix+"members")
      .select("publisher")
      .eq("user_id", user.id)
      .maybeSingle();
    if (!member) return reply({}, 403);
    publisher=member.publisher
 }
 if(action==='list'){
 let query=db.from(prefix+'predictions').select(publisher?'id,name,items,ticket,week,created_at,status':'name,items,ticket,week,created_at').order('created_at',{ascending:false})
 if(!publisher)query=query.neq('status','hidden')
 const {data,error}=await query
 return error?reply({},500):reply({rows:data})
 }
 if(action==='moderate'&&publisher&&['reviewed','hidden'].includes(body.status)){
 const {error}=await db.from(prefix+'predictions').update({status:body.status}).eq('id',body.id).select('id').single()
 return error?reply({},400):reply({ok:true})
 }
 if(action==='submit'){
 const {data}=await db.from(prefix+'board').select('payload').eq('league',league).single()
 const entry=data&&prediction(data.payload,body)
 if(!entry)return reply({},422)
 const {error}=await db.from(prefix+'predictions').insert(entry)
 if(error)return reply({},error.code==='23505'?409:500)
 const {data:devices}=await db.from(prefix+'devices').select('endpoint,keys,'+prefix+'members!inner(publisher)').eq(prefix+'members.publisher',true)
 const alerts=await Promise.allSettled((devices||[]).map(d=>notify({endpoint:d.endpoint,keys:d.keys},'prediction')))
 return reply({ok:true,alertQueued:alerts.some(x=>x.status==='fulfilled')})
 }
    if (action === "read") {
      const { data } = await db
        .from(prefix+"board")
        .select("payload")
        .eq("league", league)
        .single();
      return data?.payload?.league===league ? reply({ board: data.payload, publicKey,publisher,shareUrl:publisher ? (du ? (secret ? site+"#league="+secret : undefined) : site) : undefined }) : reply({}, 404);
    }
    if (action === "publish" && publisher) {
      if (
        board?.league !== league ||
        board.year !== 2026 ||
        ((du || hunt) && (board.consolation?.type!=="consolation" || board.consolation?.teams?.length!==6 || !board.consolation?.outcomes)) || board.teams?.length !== (hunt?8:6) || board.members?.length!==memberCount || !board.lines || !board.outcomes || !Number.isFinite(Date.parse(board.closes)) ||
        !Number.isFinite(Date.parse(board.at))
      )
        return reply({}, 400);
      const { data: last } = await db
        .from(prefix+"board")
        .select("payload")
        .eq("league", league)
        .maybeSingle();
      if (last && Date.parse(last.payload.at) >= Date.parse(board.at))
        return reply({}, 409);
      const { error } = await db
        .from(prefix+"board")
        .upsert({ league, payload: board });
      if (error) throw error;
      const { data: devices, error: err } = await db
        .from(prefix+"devices")
        .select("endpoint,keys");
      if (err) throw err;
      const results = await Promise.allSettled(devices.map(d=>notify(d)));
      return reply({
        saved: true,
        failed: results.filter((x) => x.status === "rejected").length,
      });
    }
    if (!publisher||!token)return reply({},403)
 const {data:{user}}=await db.auth.getUser(token)
 if(!user)return reply({},401)
 if (!validEndpoint(sub?.endpoint)) return reply({}, 400);
    const { endpoint, keys } = sub;
    if (action === "enable") {
      if (!validKey(keys?.auth, 16) || !validKey(keys?.p256dh, 65))
        return reply({}, 400);
      const { error } = await db
        .from(prefix+"devices")
        .upsert({ endpoint, keys, user_id: user.id });
      if (error) throw error;
    } else if (action === "disable") {
      const { error } = await db
        .from(prefix+"devices")
        .delete()
        .eq("user_id", user.id)
        .eq("endpoint", endpoint);
      if (error) throw error;
    } else if (action === "test") {
      const { data } = await db
        .from(prefix+"devices")
        .select("endpoint,keys")
        .eq("user_id", user.id)
        .eq("endpoint", endpoint)
        .single();
      if (!data) return reply({}, 403);
      await notify(data);
    } else return reply({}, 400);
    return reply({ ok: true });
  } catch {
    return reply({}, 500);
  }
});

}
