// Pure, offline staging check. No endpoint, write permissions or event ingestion.
// The binding must come from a trusted checkout record and the receipt from a
// fresh server-side sandbox lookup. Neither may come from the browser or URL.
import { catalog } from "./policy.ts";

export type SandboxBinding = {
  customer: string;
  subscription: string;
  parent: string;
  profile: string;
  product: string;
  price: string;
  plan: keyof typeof catalog;
  interval: "month" | "year";
};
type Row = Record<string, unknown>;
const row = (x: unknown): Row =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Row) : {};
function single(x: unknown) {
  const { data, has_more } = row(x);
  return has_more === false && Array.isArray(data) && data.length === 1
    ? row(data[0])
    : {};
}
const tiers = {
  Foundation: "foundation",
  Fundamentals: "fundamentals",
  "Position Development": "position-development",
  "Elite Coaching": "elite-coaching",
} as const;

// Only straightforward, fully settled new purchases and continuous renewals.
// Missing, stale, discounted, mixed or ambiguous receipts confer no eligibility.
// This decision expires and must never be persisted as an indefinite grant.
export function eligibleReceipt(
  binding: SandboxBinding,
  snapshot: unknown,
  now: number,
) {
  const b = binding;
  if (
    !Object.hasOwn(catalog, b.plan) ||
    !["month", "year"].includes(b.interval) ||
    Object.values(b).some((v) => typeof v !== "string" || !v.trim()) ||
    !Number.isSafeInteger(now) ||
    now <= 0
  )
    return null;
  const s = row(snapshot),
    i = row(s.latest_invoice);
  const item = single(s.items),
    price = row(item.price),
    cycle = row(price.recurring);
  const line = single(i.lines),
    period = row(line.period);
  const details = row(row(i.parent).subscription_details);
  const purchase = row(row(line.parent).subscription_item_details);
  const billed = row(row(line.pricing).price_details);
  const paid = row(i.status_transitions).paid_at;
  const amount = catalog[b.plan][b.interval === "month" ? 0 : 1];
  const matches = (m: Row) =>
    m.source === "repformed_family_sandbox" &&
    m.profile === b.profile &&
    m.parent === b.parent &&
    m.plan === b.plan &&
    m.interval === b.interval;
  if (
    s.object !== "subscription" ||
    s.livemode !== false ||
    s.status !== "active" ||
    s.id !== b.subscription ||
    s.customer !== b.customer ||
    s.pause_collection !== null ||
    !matches(row(s.metadata)) ||
    !matches(row(details.metadata)) ||
    row(s.automatic_tax).enabled !== true ||
    item.subscription !== s.id ||
    item.quantity !== 1 ||
    typeof item.id !== "string" ||
    !item.id ||
    price.id !== b.price ||
    price.product !== b.product ||
    price.livemode !== false ||
    price.tax_behavior !== "exclusive" ||
    price.currency !== "usd" ||
    price.unit_amount !== amount ||
    cycle.interval !== b.interval ||
    cycle.interval_count !== 1 ||
    i.object !== "invoice" ||
    i.livemode !== false ||
    i.status !== "paid" ||
    typeof i.id !== "string" ||
    !i.id ||
    i.customer !== b.customer ||
    details.subscription !== s.id ||
    i.currency !== "usd" ||
    (i.billing_reason !== "subscription_create" &&
      i.billing_reason !== "subscription_cycle") ||
    i.subtotal !== amount ||
    i.total_excluding_tax !== amount ||
    i.amount_remaining !== 0 ||
    typeof i.total !== "number" ||
    !Number.isSafeInteger(i.total) ||
    i.total < amount ||
    i.amount_paid !== i.total ||
    i.amount_due !== i.total ||
    i.post_payment_credit_notes_amount !== 0 ||
    row(i.automatic_tax).enabled !== true ||
    row(i.automatic_tax).status !== "complete" ||
    !Array.isArray(i.total_taxes) ||
    i.total_taxes.some(
      (t) =>
        row(t).tax_behavior !== "exclusive" ||
        !Number.isSafeInteger(row(t).amount) ||
        Number(row(t).amount) < 0,
    ) ||
    i.total_taxes.reduce((n, t) => n + Number(row(t).amount), amount) !==
      i.total ||
    line.livemode !== false ||
    line.invoice !== i.id ||
    line.quantity !== 1 ||
    line.amount !== amount ||
    line.currency !== "usd" ||
    billed.price !== b.price ||
    billed.product !== b.product ||
    purchase.subscription_item !== item.id ||
    purchase.proration !== false ||
    typeof paid !== "number" ||
    !Number.isSafeInteger(paid) ||
    typeof period.start !== "number" ||
    typeof period.end !== "number" ||
    !Number.isSafeInteger(period.start) ||
    !Number.isSafeInteger(period.end) ||
    period.start !== item.current_period_start ||
    period.end !== item.current_period_end ||
    period.start > paid ||
    paid > now ||
    now >= period.end ||
    (s.cancel_at !== null &&
      (typeof s.cancel_at !== "number" ||
        !Number.isSafeInteger(s.cancel_at) ||
        now >= s.cancel_at))
  )
    return null;
  return {
    profile: b.profile,
    tier: tiers[b.plan],
    invoice: i.id,
    paidAt: paid,
    expiresAt:
      typeof s.cancel_at === "number"
        ? Math.min(period.end, s.cancel_at)
        : period.end,
  };
}
