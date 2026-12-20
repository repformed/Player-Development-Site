import {createClient} from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";

const catalog = {
  Foundation: [999, 9900],
  Fundamentals: [1999, 19900],
  "Position Development": [3999, 39900],
  Elite: [6999, 69900],
};
// This draft is specific to the private fictional staging project. Do not
// infer the return host from a request, a URL parameter or deployment aliases.
const stageOrigin = "https://repformed-v2-stage-20261216.pages.dev";
const stageProject = "https://yerzoxhajfxwxtjmoisy.supabase.co";
// A redirect never proves activation. Family controls reload their own state.
const familyControls = stageOrigin + "/#profiles";
const headers = {
  "Access-Control-Allow-Origin": stageOrigin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (status:number, message:object) => Response.json(message,{status,headers});

Deno.serve(async req => {
  if (req.headers.get("Origin") !== stageOrigin) return reply(403,{error:"Private staging only."});
  if (Deno.env.get("SUPABASE_URL") !== stageProject) return reply(503,{error:"Private staging unavailable."});
  if (req.method === "OPTIONS") return new Response(null,{headers});
  if (req.method !== "POST") return reply(405,{error:"Use POST."});
  const db = createClient(stageProject,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = req.headers.get("Authorization")?.replace(/^Bearer /i,"");
  if (!token) return reply(401,{error:"Sign in first."});
  const {data:{user}} = await db.auth.getUser(token);
  if (user?.email?.toLowerCase() !== "repformed@gmail.com" || !user) return reply(403,{error:"Sandbox enrollment is private."});
  const {profile,plan,interval} = await req.json().catch(()=>({}));
  if (typeof profile !== "string" || !Object.hasOwn(catalog,plan) || !["month","year"].includes(interval)) return reply(400,{error:"Select an athlete, package and billing frequency."});
  try {
    const athlete = await db.from("player_profiles").select("id").eq("owner_id",user.id).eq("id",profile).maybeSingle().throwOnError();
    if (!athlete.data) return reply(403,{error:"Choose an athlete from your family."});
    const demo = await db.from("showcase_profiles").select("id").eq("id",profile).maybeSingle().throwOnError();
    if (demo.data) return reply(409,{error:"This athlete already has complimentary access."});
    const key = Deno.env.get("STRIPE_SANDBOX_SECRET_KEY") || "";
    if (!/^(sk|rk)_test_/.test(key)) return reply(503,{error:"Sandbox checkout is awaiting configuration."});
    const stripe = new Stripe(key);
    const amount = catalog[plan as keyof typeof catalog][interval === "year" ? 1 : 0];
    const metadata = {profile, parent:user.id, plan, interval, source:"repformed_family_sandbox"};
    const session = await stripe.checkout.sessions.create({
      mode:"subscription", payment_method_types:["card"], customer_email:user.email,
      client_reference_id:profile, metadata, subscription_data:{metadata},
      line_items:[{quantity:1,price_data:{currency:"usd",unit_amount:amount,recurring:{interval},product_data:{name:"Repformed " + plan}}}],
      success_url:familyControls,
      cancel_url:familyControls,
    },{idempotencyKey:"rf-family-"+profile+"-"+plan+"-"+interval+"-"+Math.floor(Date.now()/86400000)});
    if (session.livemode || !session.url) throw new Error("Invalid checkout mode");
    return reply(200,{url:session.url});
  } catch {
    return reply(503,{error:"Unable to open checkout. Try again."});
  }
});
