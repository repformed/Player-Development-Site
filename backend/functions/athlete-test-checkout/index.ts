import { createClient } from "npm:@supabase/supabase-js@2";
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
    const session = await stripe.checkout.sessions.create(
      sessionParams(choice, user.id),
      {
        idempotencyKey: [
          "rf-tax-test-v1",
          user.id,
          profile,
          choice.plan,
          choice.interval,
          Math.floor(Date.now() / 3600000),
        ].join("-"),
      },
    );
    if (
      session.livemode !== false || !session.automatic_tax.enabled ||
      !session.url ||
      new URL(session.url).origin !== "https://checkout.stripe.com"
    ) return unavailable();
    return reply(200, { url: session.url });
  } catch {
    return unavailable();
  }
});
