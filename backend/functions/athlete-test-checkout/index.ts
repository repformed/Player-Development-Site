import { createClient } from "npm:@supabase/supabase-js@2";
import { checkoutAction, matchesSession, type Pending } from "./pending.ts";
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
    "authorization, apikey, content-type, x-client-info",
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
  const choice = selection(await req.json().catch(() => null));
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
    const [parent, athlete, link] = await Promise.all([
      db.from("member_accounts").select("user_id").eq("user_id", user.id).eq(
        "account_type",
        "parent",
      ).maybeSingle().throwOnError(),
      db.from("player_profiles").select("id").eq("id", profile).eq(
        "owner_id",
        user.id,
      ).eq("age_group", "18+").maybeSingle().throwOnError(),
      db.from("family_athlete_links").select("profile_id").eq(
        "profile_id",
        profile,
      ).is("revoked_at", null).maybeSingle().throwOnError(),
    ]);
    if (!parent.data || !athlete.data || !link.data) return denied();
    const demo = await db.from("showcase_profiles").select("id").eq(
      "id",
      profile,
    ).maybeSingle().throwOnError();
    if (demo.data) {
      return reply(409, {
        error: "This athlete already has complimentary access.",
      });
    }
    const eligibility = await db.from("delivery_athlete_settings").select(
      "profile_id",
    )
      .eq("profile_id", profile).eq("state", "paused").is("package_id", null)
      .maybeSingle().throwOnError();
    if (!eligibility.data) return denied();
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
    const { data: row } = await db.from(table).select("*").eq(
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
