import { origin } from "./policy.ts";

// Non-secret identifier for the restricted fictional sandbox configuration.
export const portalConfig = "bpc_1UqGz2CfAbrv78bRKv3U2ayy";

type RecordData = Record<string, unknown>;
function row(value: unknown): RecordData {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordData)
    : {};
}

function boundPortal(
  parent: string,
  profile: string,
  reservation: unknown,
  state: unknown,
  now: number,
  expired: boolean,
) {
  const r = row(reservation);
  const window = row(state);
  const prior = row(window.previous);
  const binding = row(prior.binding);
  if (
    !parent ||
    !profile ||
    r.parent_id !== parent ||
    r.profile_id !== profile ||
    r.retired_at !== null ||
    typeof r.intent_id !== "string" ||
    !r.intent_id ||
    typeof r.session_id !== "string" ||
    !/^cs_test_[a-zA-Z0-9]+$/.test(r.session_id) ||
    window.closed !== false ||
    binding.parent !== parent ||
    binding.profile !== profile ||
    !r.plan ||
    !r.cadence ||
    binding.plan !== r.plan ||
    binding.interval !== r.cadence ||
    typeof binding.customer !== "string" ||
    !/^cus_[a-zA-Z0-9]+$/.test(binding.customer) ||
    typeof binding.subscription !== "string" ||
    !/^sub_[a-zA-Z0-9]+$/.test(binding.subscription) ||
    !Number.isSafeInteger(now) ||
    typeof prior.paidAt !== "number" ||
    typeof prior.expiresAt !== "number" ||
    !Number.isSafeInteger(prior.paidAt) ||
    !Number.isSafeInteger(prior.expiresAt) ||
    prior.paidAt > now ||
    prior.paidAt >= prior.expiresAt ||
    now >= prior.expiresAt !== expired
  )
    return null;
  return {
    customer: binding.customer,
    configuration: portalConfig,
    return_url: origin + "/#profiles",
  };
}

export function allowedPortal(value: unknown) {
  const config = row(value);
  const features = row(config.features);
  const cancel = row(features.subscription_cancel);
  return (
    config.id === portalConfig &&
    config.active === true &&
    config.livemode === false &&
    row(config.metadata).scope === "repformed_fictional_family_v1" &&
    row(config.login_page).enabled === false &&
    config.default_return_url === origin + "/#profiles" &&
    cancel.enabled === true &&
    cancel.mode === "at_period_end" &&
    row(features.invoice_history).enabled === true &&
    row(features.payment_method_update).enabled === true &&
    row(features.subscription_update).enabled === false &&
    row(features.customer_update).enabled === false
  );
}

export function billingDestination(url: unknown) {
  if (
    typeof url !== "string" ||
    !/^https:\/\/billing\.stripe\.com\/p\/session(?:\?secret=|\/)test_[a-zA-Z0-9_-]+$/.test(
      url,
    )
  )
    return null;
  return url;
}

export function billingRequest(
  parent: string,
  profile: string,
  reservation: unknown,
  state: unknown,
  now: number,
) {
  return boundPortal(parent, profile, reservation, state, now, false);
}

// Only the existing customer's billing portal may reopen after a failed renewal.
// This path never creates a checkout, applies a receipt or extends paid time.
export async function renewalBilling(
  parent: string,
  profile: string,
  reservation: unknown,
  state: unknown,
  now: number,
  read: (path: string) => Promise<unknown>,
) {
  const params = boundPortal(parent, profile, reservation, state, now, true);
  if (!params) return null;
  const r = row(reservation),
    prior = row(row(state).previous),
    b = row(prior.binding);
  if (
    typeof prior.invoice !== "string" ||
    !/^in_[a-zA-Z0-9]+$/.test(prior.invoice) ||
    typeof b.price !== "string" ||
    !/^price_[a-zA-Z0-9]+$/.test(b.price)
  )
    return null;
  const session = row(await read("checkout/sessions/" + r.session_id));
  const m = row(session.metadata);
  if (
    session.object !== "checkout.session" ||
    session.id !== r.session_id ||
    session.livemode !== false ||
    session.mode !== "subscription" ||
    session.status !== "complete" ||
    session.payment_status !== "paid" ||
    session.customer !== b.customer ||
    session.subscription !== b.subscription ||
    session.client_reference_id !== profile ||
    m.source !== "repformed_family_sandbox" ||
    m.intent !== r.intent_id ||
    m.parent !== parent ||
    m.profile !== profile ||
    m.plan !== r.plan ||
    m.interval !== r.cadence
  )
    return null;
  const sub = row(
    await read("subscriptions/" + b.subscription + "?expand[]=latest_invoice"),
  );
  const inv = row(sub.latest_invoice),
    details = row(row(inv.parent).subscription_details);
  const items = row(sub.items);
  const item =
    Array.isArray(items.data) && items.data.length === 1
      ? row(items.data[0])
      : {};
  if (
    sub.object !== "subscription" ||
    sub.livemode !== false ||
    sub.customer !== b.customer ||
    sub.id !== b.subscription ||
    sub.status !== "past_due" ||
    row(sub.metadata).intent !== r.intent_id ||
    items.has_more !== false ||
    row(item.price).id !== b.price ||
    item.current_period_start !== prior.expiresAt ||
    typeof item.current_period_end !== "number" ||
    now >= item.current_period_end ||
    inv.object !== "invoice" ||
    inv.livemode !== false ||
    inv.status !== "open" ||
    inv.paid === true ||
    inv.customer !== b.customer ||
    inv.billing_reason !== "subscription_cycle" ||
    typeof inv.id !== "string" ||
    !/^in_[a-zA-Z0-9]+$/.test(inv.id) ||
    inv.id === prior.invoice ||
    inv.attempted !== true ||
    !Number.isSafeInteger(inv.amount_remaining) ||
    Number(inv.amount_remaining) <= 0 ||
    details.subscription !== b.subscription ||
    row(details.metadata).intent !== r.intent_id
  )
    return null;
  return params;
}
