// This module has no I/O. The billing amounts are cents for one athlete.
export const catalog = {
  Foundation: [999, 9900],
  Fundamentals: [1999, 19900],
  "Position Development": [3999, 39900],
  "Elite Coaching": [6999, 69900],
} as const;
export const staging = "https://yerzoxhajfxwxtjmoisy.supabase.co";
export const origin = "https://repformed-v2-stage-20261216.pages.dev";
// The four single-price subscriptions stream video only while access is active.
// Recheck the Texas rule before paid launch. This code is not for camp fees.
export const courseTaxCode = "txcd_10402200";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function selection(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const { profile, plan, interval } = input as Record<string, unknown>;
  if (
    typeof profile !== "string" || !uuid.test(profile) ||
    typeof plan !== "string" ||
    (interval !== "year" && interval !== "month")
  ) return null;
  const name = plan === "Elite" ? "Elite Coaching" : plan;
  if (!Object.hasOwn(catalog, name)) return null;
  return {
    profile,
    plan: name as keyof typeof catalog,
    interval: interval as "month" | "year",
  };
}
export function configured(
  project: string,
  caller: string | null,
  secret: string,
  account: string,
) {
  return project === staging && caller === origin &&
    /^(sk|rk)_test_[a-zA-Z0-9]+$/.test(secret) &&
    /^acct_[a-zA-Z0-9]+$/.test(account);
}
type Registration = {
  country: string;
  livemode: boolean;
  status: string;
  country_options: { us?: { type: string; state: string } };
};
export function texasSandbox(reg: Registration) {
  return reg.livemode === false && reg.status === "active" &&
    reg.country === "US" &&
    reg.country_options.us?.type === "state_sales_tax" &&
    reg.country_options.us.state === "TX";
}
export function sessionParams(
  choice: NonNullable<ReturnType<typeof selection>>,
  parent: string,
) {
  const { profile, plan, interval } = choice;
  const metadata = {
    profile,
    parent,
    plan,
    interval,
    source: "repformed_family_sandbox",
  };
  return {
    mode: "subscription" as const,
    payment_method_types: ["card" as const],
    automatic_tax: { enabled: true },
    billing_address_collection: "required" as const,
    client_reference_id: profile,
    metadata,
    subscription_data: { metadata },
    line_items: [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: catalog[plan][interval === "year" ? 1 : 0],
        tax_behavior: "exclusive" as const,
        recurring: { interval },
        product_data: { name: plan, tax_code: courseTaxCode },
      },
    }],
    // The return URL is navigation only. It cannot grant or update a package.
    success_url: origin + "/#profiles",
    cancel_url: origin + "/#profiles",
  };
}
