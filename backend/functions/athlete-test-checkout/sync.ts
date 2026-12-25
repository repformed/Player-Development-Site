// Staging only. Every provider record comes from Stripe using server-held IDs.
// A URL, event or browser request never supplies payment evidence.
import { completedPurchase } from "./completion.ts";
import { eligibleReceipt, type PaidWindow } from "./receipt.ts";
import { matchesSession, type Pending } from "./pending.ts";

export type Session = Parameters<typeof completedPurchase>[1];
type Obj = Record<string, unknown>;
const row = (x: unknown): Obj =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Obj) : {};
export type Decision =
  | { action: "activate" | "shorten" | "renew" | "end"; evidence: PaidWindow }
  | { action: "waiting" | "unchanged" | "expired" | "review" };

export function decide(
  r: Pending,
  session: Session,
  sub: Obj,
  previous: PaidWindow | null,
  now: number,
): Decision {
  if (
    !r.session_id ||
    !matchesSession(r, session) ||
    session.object !== "checkout.session"
  )
    return { action: "review" };
  if (!previous && session.status === "expired") return { action: "expired" };
  if (session.status !== "complete" || session.payment_status !== "paid")
    return { action: "waiting" };
  if (!previous) {
    const first = completedPurchase(r, session, sub, now);
    return first
      ? { action: "activate", evidence: first }
      : { action: "review" };
  }
  const b = previous.binding;
  if (
    b.customer !== session.customer ||
    b.subscription !== session.subscription ||
    b.profile !== r.profile_id ||
    b.parent !== r.parent_id ||
    b.plan !== r.plan ||
    b.interval !== r.cadence ||
    sub.object !== "subscription" ||
    sub.livemode !== false ||
    sub.id !== b.subscription ||
    sub.customer !== b.customer ||
    row(sub.metadata).intent !== r.intent_id
  )
    return { action: "review" };
  if (
    sub.status === "canceled" &&
    typeof sub.ended_at === "number" &&
    sub.ended_at >= previous.paidAt &&
    sub.ended_at <= now
  )
    return { action: "end", evidence: previous };
  const inv = row(sub.latest_invoice);
  if (
    inv.id === previous.invoice &&
    inv.livemode === false &&
    inv.customer === b.customer
  ) {
    const payments = row(inv.payments);
    const payment = row(
      Array.isArray(payments.data) && payments.data.length === 1
        ? payments.data[0]
        : null,
    );
    const pi = row(row(payment.payment).payment_intent),
      charge = row(pi.latest_charge);
    if (
      payments.has_more === false &&
      payment.invoice === previous.invoice &&
      payment.livemode === false &&
      pi.customer === b.customer &&
      pi.livemode === false &&
      typeof pi.id === "string" &&
      charge.payment_intent === pi.id &&
      charge.customer === b.customer &&
      charge.livemode === false &&
      (charge.refunded === true ||
        charge.disputed === true ||
        (typeof charge.amount_refunded === "number" &&
          charge.amount_refunded > 0))
    )
      return { action: "end", evidence: previous };
  }
  if (
    row(row(row(inv.parent).subscription_details).metadata).intent !==
    r.intent_id
  )
    return { action: "review" };
  const receipt = eligibleReceipt(b, sub, now, previous);
  if (!receipt) return { action: "review" };
  if (receipt.invoice === previous.invoice && receipt.expiresAt < previous.expiresAt)
    return { action: "shorten", evidence: { ...previous, expiresAt: receipt.expiresAt } };
  return receipt.invoice === previous.invoice
    ? { action: "unchanged" }
    : { action: "renew", evidence: receipt };
}

export async function reconcile(
  r: Pending,
  previous: PaidWindow | null,
  get: (path: string) => Promise<unknown>,
  now: number,
): Promise<Decision> {
  if (!r.session_id || !/^cs_test_[A-Za-z0-9]+$/.test(r.session_id))
    return { action: "review" };
  const session = (await get("checkout/sessions/" + r.session_id)) as Session;
  if (
    !matchesSession(r, session) ||
    session.status !== "complete" ||
    session.payment_status !== "paid"
  )
    return decide(r, session, {}, previous, now);
  if (
    typeof session.subscription !== "string" ||
    !/^sub_[A-Za-z0-9]+$/.test(session.subscription)
  )
    return { action: "review" };
  const sub = row(
    await get(
      "subscriptions/" + session.subscription + "?expand[]=latest_invoice",
    ),
  );
  const invoice = row(sub.latest_invoice);
  if (
    typeof invoice.id === "string" &&
    /^in_[A-Za-z0-9]+$/.test(invoice.id) &&
    sub.status !== "canceled"
  )
    invoice.payments = await get(
      "invoice_payments?invoice=" +
        invoice.id +
        "&expand[]=data.payment.payment_intent.latest_charge",
    );
  else delete invoice.payments;
  return decide(r, session, sub, previous, now);
}

export function stripeReader(key: string) {
  if (!/^(rk|sk)_test_[A-Za-z0-9]+$/.test(key)) throw Error("Sandbox only");
  return async (path: string) => {
    const res = await fetch("https://api.stripe.com/v1/" + path, {
      redirect: "error",
      signal: AbortSignal.timeout(9000),
      headers: {
        Authorization: "Bearer " + key,
        "Stripe-Version": "2025-09-30.clover",
      },
    });
    if (!res.ok) throw Error("Stripe lookup unavailable");
    return res.json();
  };
}
