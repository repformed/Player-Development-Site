// Offline review only. Callers must independently authenticate the sandbox,
// recheck the current family link and read the reservation from the server.
// Never supply browser data or webhook payloads as either provider lookup.
import { matchesSession, type Pending } from "./pending.ts";
import { catalog, selection } from "./policy.ts";
import { eligibleReceipt } from "./receipt.ts";

type Session = Parameters<typeof matchesSession>[1] & {
  object: string;
  status: string | null;
  payment_status: string;
  currency: string | null;
  amount_subtotal: number | null;
  amount_total: number | null;
  automatic_tax: { enabled: boolean; status: string | null };
  customer: unknown;
  subscription: unknown;
  invoice: unknown;
};
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

// One initial purchase only. A paid subscription on its own does not identify
// which athlete purchased access. All three records must agree on the intent.
export function completedPurchase(
  reservation: Pending,
  session: Session,
  subscription: unknown,
  now: number,
) {
  const r = reservation;
  const choice = selection({
    profile: r.profile_id,
    plan: r.plan,
    interval: r.cadence,
  });
  const sub = obj(subscription);
  const invoice = obj(sub.latest_invoice);
  const details = obj(obj(invoice.parent).subscription_details);
  const items = obj(sub.items).data;
  const price = obj(obj(Array.isArray(items) ? items[0] : null).price);
  if (
    !choice ||
    choice.plan !== r.plan ||
    !r.session_id ||
    !r.intent_id ||
    !matchesSession(r, session) ||
    session.object !== "checkout.session" ||
    session.status !== "complete" ||
    session.payment_status !== "paid" ||
    session.currency !== "usd" ||
    session.automatic_tax.status !== "complete" ||
    session.amount_subtotal !==
      catalog[choice.plan][choice.interval === "month" ? 0 : 1] ||
    session.amount_total !== invoice.total ||
    typeof session.customer !== "string" ||
    !session.customer.startsWith("cus_") ||
    typeof session.subscription !== "string" ||
    !session.subscription.startsWith("sub_") ||
    typeof session.invoice !== "string" ||
    !session.invoice.startsWith("in_") ||
    session.invoice !== invoice.id ||
    obj(sub.metadata).intent !== r.intent_id ||
    obj(details.metadata).intent !== r.intent_id ||
    typeof price.id !== "string" ||
    !price.id.startsWith("price_") ||
    typeof price.product !== "string" ||
    !price.product.startsWith("prod_")
  )
    return null;
  const result = eligibleReceipt(
    {
      ...choice,
      customer: session.customer,
      subscription: session.subscription,
      parent: r.parent_id,
      price: price.id,
      product: price.product,
    },
    sub,
    now,
  );
  const created = Date.parse(r.created_at);
  if (
    !result ||
    !Number.isFinite(created) ||
    result.paidAt * 1000 < created - 60000
  )
    return null;
  return { ...result, intent: r.intent_id, session: r.session_id };
}
