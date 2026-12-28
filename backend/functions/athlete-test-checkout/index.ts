import { athleteSignedIn } from "./athleteLogin.ts";
import { allowedPortal, billingDestination, billingRequest, renewalBilling, portalConfig } from "./portal.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkoutAction, matchesSession, type Pending } from "./pending.ts";
import { reconcile, stripeReader } from "./sync.ts";
import Stripe from "npm:stripe@17";
import {
  configured,
  origin,
  selection,
  sessionParams,
  texasSandbox,
} from "./policy.ts";

const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    // Browser Run adds these two headers to requests from the private staging site.
    // They do not grant access here. The parent session and profile checks below still apply.
    "authorization, apikey, content-type, x-client-info, cf-access-client-id, cf-access-client-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply = (status: number, message: object) =>
  Response.json(message, { status, headers });
const unavailable = () =>
  reply(503, { error: "Fictional checkout is unavailable." });
const denied = () =>
  reply(403, { error: "Choose an eligible fictional family athlete." });
const env = (name: string) => Deno.env.get(name) ?? "";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  const project = env("SUPABASE_URL");
  const key = env("STRIPE_SANDBOX_SECRET_KEY");
  const account = env("STRIPE_SANDBOX_ACCOUNT_ID");
  if (!configured(project, req.headers.get("Origin"), key, account)) {
    return unavailable();
  }
  const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply(401, { error: "Sign in first." });
  const body = await req.json().catch(() => null);
  const billing = body?.action === "billing";
  const checkOnly = billing || body?.action === "eligibility";
  if (body?.action !== undefined && !checkOnly && body.action !== "checkout") {
    return reply(400, { error: "Unknown checkout action." });
  }
  const choice = selection(checkOnly
    ? { profile: body.profile, plan: "Foundation", interval: "month" }
    : body);
  if (!choice) {
    return reply(400, { error: "Select an athlete, plan and billing period." });
  }
  try {
    const db = createClient(project, env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await db.auth.getUser(token);
    if (
      error || !user?.email_confirmed_at ||
      !env("FICTIONAL_PARENT_IDS").split(",").map((s) => s.trim()).includes(
        user.id,
      )
    ) return denied();
    const { profile } = choice;
    const eligibility = await db.rpc("fictional_checkout_eligible", {
      buyer: user.id,
      athlete: profile,
    }).throwOnError();
    const buyerId = user.id;
    async function loginBlock() {
      const link = await db.from("family_athlete_links").select("athlete_user_id")
        .eq("profile_id",profile).is("revoked_at",null).maybeSingle().throwOnError();
      const learner = link.data?.athlete_user_id;
      if (!learner || learner === buyerId) return denied();
      const auth = await db.auth.admin.getUserById(learner);
      if (auth.error && auth.error.status !== 404) return unavailable();
      if (!athleteSignedIn(learner,auth.data.user,Date.now())) {
        return checkOnly
          ? reply(200,{eligible:false,status:"login_required"})
          : reply(422,{error:"Athlete sign-in required before test checkout."});
      }
      return null;
    }
    async function eligibilityReply(body: {eligible:boolean;status:string;resume?:unknown}) {
      if (body.eligible) {
        const blocked = await loginBlock();
        if (blocked) return blocked;
      }
      return reply(200,body);
    }
    // On return from Stripe the authenticated parent can refresh a prior reservation.
    // Refuse caller-supplied session IDs, receipts, plans and status.
    if(checkOnly){
      const {data:r,error:lookupError}=await db.from("fictional_pending_checkout")
        .select("*").is("retired_at",null).eq("parent_id",user.id).eq("profile_id",profile).maybeSingle<Pending>();
      if(lookupError)return unavailable();
      if (billing) {
        if (!r?.session_id || eligibility.data !== false) return denied();
        const {data:current} = await db.rpc("fictional_paid_state",{
          reservation:r.intent_id
        }).throwOnError();
        const now = Math.floor(Date.now()/1000);
        if (!current?.previous || current.closed !== false) return denied();
        const read = stripeReader(key);
        if ((await read("account")).id !== account) return unavailable();
        const decision = await reconcile(r, current.previous, read, now);
        const params = decision.action === "unchanged"
          ? billingRequest(user.id, profile, r, current, now)
          : decision.action === "review"
          ? await renewalBilling(user.id, profile, r, current, now, read)
          : null;
        if (!params) return denied();
        if (!allowedPortal(await read("billing_portal/configurations/"+portalConfig)))
          return unavailable();
        const stripe = new Stripe(key);
        const portal = await stripe.billingPortal.sessions.create(params);
        const url = billingDestination(portal.url);
        if (!url || portal.livemode !== false || portal.customer !== params.customer ||
            portal.configuration !== portalConfig || portal.return_url !== params.return_url)
          return unavailable();
        return reply(200,{url});
      }
      const resume = r && eligibility.data === true
        ? selection({profile, plan:r.plan, interval:r.cadence}) : null;
      if (r && !r.session_id && resume) {
        const retry = checkoutAction(r, resume, user.id, Date.now());
        return retry.kind === "create"
          ? await eligibilityReply({eligible:true,status:"waiting",resume})
          : reply(200,{eligible:false,status:"review"});
      }
      if(r?.session_id){
        const {data:state}=await db.rpc("fictional_paid_state",{reservation:r.intent_id}).throwOnError();

        const read=stripeReader(key);
        if((await read("account")).id!==account)return unavailable();
        if(state?.closed){
          const prior=state.previous;
          const binding=prior?.binding;
          if(binding?.profile!==profile||binding.parent!==user.id||
            !/^sub_[a-zA-Z0-9]+$/.test(binding.subscription))return unavailable();
          const sub=await read("subscriptions/"+binding.subscription);
          if(sub.object!=="subscription"||sub.livemode!==false||sub.id!==binding.subscription||
            sub.customer!==binding.customer||sub.metadata?.intent!==r.intent_id||
            sub.status!=="canceled"||!Number.isSafeInteger(sub.ended_at)||
            sub.ended_at<prior.paidAt||sub.ended_at>Math.floor(Date.now()/1000))
            return reply(200,{eligible:false,status:"closed"});
          const {data:released}=await db.rpc("fictional_retire_checkout",{
            reservation:r.intent_id,buyer:user.id,athlete:profile,
            subscription_ref:sub.id,customer_ref:sub.customer
          }).throwOnError();
          if(!released)return reply(200,{eligible:false,status:"closed"});
          const ready=await db.rpc("fictional_checkout_eligible",{buyer:user.id,athlete:profile}).throwOnError();
          return await eligibilityReply({eligible:ready.data===true,status:"closed"});
        }
        const decision=await reconcile(r,state?.previous??null,read,Math.floor(Date.now()/1000));
        if(decision.action==="review" && eligibility.data===false &&
           await renewalBilling(user.id,profile,r,state,Math.floor(Date.now()/1000),read)){
          return reply(200,{eligible:false,status:"payment_due"});
        }
        if("evidence" in decision){
          await db.rpc("fictional_paid_apply",{reservation:r.intent_id,session_ref:r.session_id,
            prior_invoice:state?.previous?.invoice??null,action:decision.action,evidence:decision.evidence}).throwOnError();
        } else if(decision.action==="expired"&&!state) {
          await db.from("fictional_pending_checkout").delete().eq("intent_id",r.intent_id).eq("session_id",r.session_id).throwOnError();
        }
        return await eligibilityReply({
          eligible:eligibility.data===true && (decision.action==="expired" ||
            (decision.action==="waiting" && !state && !!resume)),
          status:decision.action,
          resume:decision.action==="waiting" && !state ? resume : null,
        });
      }
    }
    // Keep billing and reconciliation available for existing receipts.
    if (eligibility.data !== true) {
      return checkOnly ? reply(200, {eligible:false}) : denied();
    }
    const blocked = await loginBlock();
    if (blocked) return blocked;
    if (checkOnly) return reply(200,{eligible:true});
    const stripe = new Stripe(key);
    if ((await stripe.accounts.retrieve()).id !== account) return unavailable();
    const settings = await stripe.tax.settings.retrieve();
    if (settings.livemode !== false || settings.status !== "active") {
      return unavailable();
    }
    const regs = await stripe.tax.registrations.list({
      status: "active",
      limit: 100,
    });
    if (!regs.data.some(texasSandbox)) return unavailable();
    // The unique athlete row survives concurrent clicks, plan changes,
    // dropped responses and the hour boundary. No completed session is
    // cleared by this route. Fulfillment requires separate verification.
    const table = "fictional_pending_checkout";
    const pending = () =>
      reply(409, {
        error:
          "This athlete already has a checkout in progress. Return to the original plan or contact support.",
      });
    const reserved = await db.from(table).insert({
      parent_id: user.id,
      profile_id: profile,
      plan: choice.plan,
      cadence: choice.interval,
    });
    if (reserved.error && reserved.error.code !== "23505") return unavailable();
    const { data: row } = await db.from(table).select("*").is("retired_at",null).eq(
      "profile_id",
      profile,
    )
      .eq("parent_id", user.id).maybeSingle<Pending>().throwOnError();
    if (!row) return unavailable();
    const action = checkoutAction(row, choice, user.id, Date.now());
    if (action.kind === "hold") return pending();
    const params = sessionParams(choice, user.id);
    const metadata = { ...params.metadata, intent: row.intent_id };
    const session = action.kind === "lookup"
      ? await stripe.checkout.sessions.retrieve(action.id)
      : await stripe.checkout.sessions.create({
        ...params,
        metadata,
        subscription_data: { metadata },
      }, { idempotencyKey: action.key });
    if (!matchesSession(row, session)) return unavailable();
    if (session.status === "expired") {
      if (row.session_id === session.id) {
        await db.from(table).delete().eq("intent_id", row.intent_id)
          .eq("session_id", session.id).throwOnError();
        return reply(409, { error: "Checkout expired. Choose a plan again." });
      }
      return unavailable();
    }
    if (
      !action.same || session.status !== "open" ||
      session.payment_status !== "unpaid"
    ) return pending();
    if (
      !session.url ||
      new URL(session.url).origin !== "https://checkout.stripe.com"
    ) return unavailable();
    if (action.kind === "create") {
      const saved = await db.from(table).update({ session_id: session.id }).eq(
        "intent_id",
        row.intent_id,
      )
        .is("session_id", null).select("session_id").maybeSingle()
        .throwOnError();
      if (!saved.data) {
        const retry = await db.from(table).select("session_id").eq(
          "intent_id",
          row.intent_id,
        )
          .maybeSingle().throwOnError();
        if (retry.data?.session_id !== session.id) return unavailable();
      }
    }
    return reply(200, { url: session.url });
  } catch {
    return unavailable();
  }
});
