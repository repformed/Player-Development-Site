import { origin } from "./policy.ts";

// Non-secret identifier for the restricted fictional sandbox configuration.
export const portalConfig = "bpc_1UqGz2CfAbrv78bRKv3U2ayy";

type RecordData = Record<string, unknown>;
function row(value: unknown): RecordData {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as RecordData : {};
}

export function billingRequest(
  parent: string, profile: string, reservation: unknown, state: unknown, now: number,
) {
  const r = row(reservation);
  const window = row(state);
  const prior = row(window.previous);
  const binding = row(prior.binding);
  if (!parent || !profile || r.parent_id !== parent || r.profile_id !== profile ||
      r.retired_at !== null || typeof r.intent_id !== "string" || !r.intent_id ||
      typeof r.session_id !== "string" || !/^cs_test_[a-zA-Z0-9]+$/.test(r.session_id) ||
      window.closed !== false || binding.parent !== parent || binding.profile !== profile ||
      !r.plan || !r.cadence || binding.plan !== r.plan || binding.interval !== r.cadence ||
      typeof binding.customer !== "string" || !/^cus_[a-zA-Z0-9]+$/.test(binding.customer) ||
      typeof binding.subscription !== "string" || !/^sub_[a-zA-Z0-9]+$/.test(binding.subscription) ||
      !Number.isSafeInteger(now) || typeof prior.paidAt !== "number" ||
      typeof prior.expiresAt !== "number" || !Number.isSafeInteger(prior.paidAt) ||
      !Number.isSafeInteger(prior.expiresAt) || prior.paidAt > now || now >= prior.expiresAt)
    return null;
  return {customer:binding.customer, configuration:portalConfig, return_url:origin+"/#profiles"};
}

export function allowedPortal(value: unknown) {
  const config = row(value);
  const features = row(config.features);
  const cancel = row(features.subscription_cancel);
  return config.id === portalConfig && config.active === true && config.livemode === false &&
    row(config.metadata).scope === "repformed_fictional_family_v1" &&
    row(config.login_page).enabled === false && config.default_return_url === origin+"/#profiles" &&
    cancel.enabled === true && cancel.mode === "at_period_end" &&
    row(features.invoice_history).enabled === true &&
    row(features.payment_method_update).enabled === true &&
    row(features.subscription_update).enabled === false &&
    row(features.customer_update).enabled === false;
}

export function billingDestination(url: unknown) {
  if (typeof url !== "string" ||
    !/^https:\/\/billing\.stripe\.com\/p\/session(?:\?secret=|\/)test_[a-zA-Z0-9_-]+$/.test(url))
    return null;
  return url;
}
