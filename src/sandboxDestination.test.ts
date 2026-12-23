import { expect, it } from "vitest";
import { sandboxDestination } from "./sandboxDestination";
import { catalog } from "../backend/functions/athlete-test-checkout/policy";
import { PACKAGE_PROPOSALS } from "./packageProposals";
it("opens only a hosted sandbox checkout", () => {
  const url = "https://checkout.stripe.com/c/pay/cs_test_123Ab#sample";
  expect(sandboxDestination(url)).toBe(url);
  for (const input of [
    null,
    {},
    url.replace("test", "live"),
    url.replace(".com", ".com.example.org"),
    url.replace("https", "http"),
    url.replace("checkout.", "fake@checkout."),
    "#profiles",
    url.replace("c/pay", "other"),
  ])
    expect(sandboxDestination(input)).toBeNull();
});
it("accepts the alternate Stripe sandbox route without broadening the host or mode", () => {
  const url = "https://checkout.stripe.com/g/pay/cs_test_123Ab#sample";
  expect(sandboxDestination(url)).toBe(url);
  for (const other of [
    url.replace("cs_test", "cs_live"),
    url.replace("stripe.com", "stripe.com.example.org"),
    url.replace("/g/", "/x/"),
    url.replace("#sample", "/more"),
    url.replace("https:", "http:"),
  ]) expect(sandboxDestination(other)).toBeNull();
});
it("shows the exact eight server prices", () => {
  expect(PACKAGE_PROPOSALS).toHaveLength(4);
  for (const tier of PACKAGE_PROPOSALS)
    expect(
      [tier.monthly, tier.annual].map((d) => Math.round(Number(d) * 100)),
    ).toEqual(catalog[tier.name as keyof typeof catalog]);
});
