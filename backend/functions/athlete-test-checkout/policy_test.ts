import {
  configured,
  origin,
  selection,
  sessionParams,
  staging,
  texasSandbox,
} from "./policy.ts";
function assert(value: unknown) {
  if (!value) throw Error("Policy check failed");
}
const profile = "91000000-0000-4000-8000-000000000001";
Deno.test("Only the isolated project and a test credential pass the environment check", () => {
  const key = "sk_" + "test_" + "placeholder";
  const account = "acct_placeholder";
  assert(configured(staging, origin, key, account));
  assert(!configured(staging, origin, key.replace("test", "live"), account));
  assert(!configured(staging, "https://repformed.com", key, account));
  assert(!configured("https://example.invalid", origin, key, account));
  assert(!configured(staging, origin, key, ""));
});
Deno.test("Tax registration must be active, Texas sales tax and in the sandbox", () => {
  const us = { state: "TX", type: "state_sales_tax" };
  const reg = {
    country: "US",
    livemode: false,
    status: "active",
    country_options: { us },
  };
  assert(texasSandbox(reg));
  for (
    const diff of [
      { livemode: true },
      { status: "scheduled" },
      { country: "CA" },
      { country_options: { us: { ...us, state: "CA" } } },
      { country_options: { us: { ...us, type: "other" } } },
    ]
  ) assert(!texasSandbox({ ...reg, ...diff }));
});
Deno.test("Malformed selection cannot choose a product or change the price", () => {
  for (
    const plan of [[], null, {}, false, "constructor", "__proto__", "Other"]
  ) assert(!selection({ profile, plan, interval: "year" }));
  assert(!selection({ profile: "", plan: "Foundation", interval: "year" }));
  assert(!selection({ profile, plan: "Foundation", interval: "week" }));
  assert(
    selection({ profile, plan: "Elite", interval: "year" })?.plan ===
      "Elite Coaching",
  );
});
for (
  const [name, month, year] of [
    ["Foundation", 999, 9900],
    ["Fundamentals", 1999, 19900],
    ["Position Development", 3999, 39900],
    ["Elite Coaching", 6999, 69900],
  ] as const
) {
  for (const interval of ["month", "year"]) {
    Deno.test(name + " " + interval + " request parameters only", () => {
      const choice = selection({
        profile,
        plan: name,
        interval,
        amount: 1,
        tax_behavior: "inclusive",
        automatic_tax: false,
      });
      if (!choice) {
        throw Error("Unknown package");
      }
      const params = sessionParams(choice, "parent");
      const item = params.line_items[0];
      assert(
        item.quantity === 1 && params.line_items.length === 1 &&
          params.automatic_tax.enabled &&
          params.billing_address_collection === "required",
      );
      assert(
        item.price_data.unit_amount === (interval === "month" ? month : year) &&
          item.price_data.tax_behavior === "exclusive" &&
          item.price_data.recurring.interval === interval,
      );
      assert(
        item.price_data.product_data.tax_code === "txcd_10402200" &&
          item.price_data.product_data.name === name,
      );
      assert(
        params.success_url === origin + "/#profiles" &&
          params.cancel_url === params.success_url,
      );
      assert(
        params.metadata.profile === profile &&
          params.subscription_data.metadata.parent === "parent",
      );
    });
  }
}
