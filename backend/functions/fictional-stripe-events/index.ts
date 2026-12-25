import Stripe from "npm:stripe@17";
import { createClient } from "npm:@supabase/supabase-js@2";
import { route, isPermitted } from "./router.ts";
import { reconcile, stripeReader } from "../athlete-test-checkout/sync.ts";
import { staging } from "../athlete-test-checkout/policy.ts";
import type { Pending } from "../athlete-test-checkout/pending.ts";

const env = (key: string) => Deno.env.get(key) ?? "";
const done = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });
const cryptoProvider = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  if (req.method !== "POST") return done(405);
  const sig = req.headers.get("stripe-signature");
  if (!sig) return done(400);
  const key = env("STRIPE_SANDBOX_SECRET_KEY");
  const secret = env("STRIPE_SANDBOX_WEBHOOK_SECRET");
  const parents = env("FICTIONAL_PARENT_IDS").split(",").filter(Boolean);
  const account = env("STRIPE_SANDBOX_ACCOUNT_ID");
  if (
    env("SUPABASE_URL") !== staging ||
    !secret.startsWith("whsec_") ||
    !parents.length ||
    !account ||
    !/^(rk|sk)_test_/.test(key)
  )
    return done(503);
  let event;
  try {
    const body = await req.text();
    if (body.length > 524288) return done(413);
    event = await new Stripe(key).webhooks.constructEventAsync(
      body,
      sig,
      secret,
      300,
      cryptoProvider,
    );
  } catch {
    return done(400);
  }
  if (event.livemode !== false || event.account || event.object !== "event")
    return done(400);
  try {
    const match = route(
      event.type,
      event.data.object as unknown as Record<string, unknown>,
    );
    if (!match) return done(204);
    const db = createClient(staging, env("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const read = stripeReader(key);
    let verified = false;
    async function verify() {
      if (!verified && (await read("account")).id !== account)
        throw Error("Wrong sandbox");
      verified = true;
    }
    let query = db
      .from("fictional_pending_checkout")
      .select("*")
      .in("parent_id", parents);
    if (match.field === "session_id")
      query = query.eq("session_id", match.value);
    else {
      let customer = match.value;
      if (match.field === "charge") {
        await verify();
        const charge = await read("charges/" + match.value);
        if (
          charge.id !== match.value ||
          charge.livemode !== false ||
          typeof charge.customer !== "string"
        )
          return done(204);
        customer = charge.customer;
      }
      const { data: intents } = await db
        .rpc("fictional_customer_intents", { customer_ref: customer })
        .throwOnError();
      if (!intents?.length) return done(204);
      query = query.in("intent_id", intents);
    }
    const { data: rows } = await query.throwOnError();
    for (const r of (rows ?? []) as Pending[]) {
      if (!isPermitted(r, parents)) continue;
      const { data: state } = await db
        .rpc("fictional_paid_state", { reservation: r.intent_id })
        .throwOnError();
      if (state?.closed) continue;
      await verify();
      const decision = await reconcile(
        r,
        state?.previous ?? null,
        read,
        Math.floor(Date.now() / 1000),
      );
      if ("evidence" in decision) {
        await db
          .rpc("fictional_paid_apply", {
            reservation: r.intent_id,
            session_ref: r.session_id,
            prior_invoice: state?.previous?.invoice ?? null,
            action: decision.action,
            evidence: decision.evidence,
          })
          .throwOnError();
      } else if (decision.action === "expired" && !state) {
        await db
          .from("fictional_pending_checkout")
          .delete()
          .eq("intent_id", r.intent_id)
          .eq("session_id", r.session_id)
          .throwOnError();
      } else if (event.type === "invoice.paid" && decision.action === "review")
        return done(503);
      else if (
        event.type === "checkout.session.completed" &&
        decision.action === "review"
      )
        return done(503);
    }
    return done(204);
  } catch {
    return done(503);
  }
});
