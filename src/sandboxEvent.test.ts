import { it, expect } from "vitest";
import {
  route,
  isPermitted,
} from "../backend/functions/fictional-stripe-events/router";
const obj = {
  object: "checkout.session",
  id: "cs_test_ABC",
  livemode: false,
  metadata: { source: "repformed_family_sandbox" },
};
it("only routes marked sandbox checkout sessions", () => {
  const select = (o: unknown) =>
    route("checkout.session.completed", {
      ...obj,
      ...(o as Record<string, unknown>),
    });
  expect(select({})).toEqual({ field: "session_id", value: obj.id });
  for (const diff of [
    { id: "cs_live_ABC" },
    { livemode: true },
    { metadata: {} },
    { object: "charge" },
  ])
    expect(select(diff)).toBeNull();
});
it("only routes known events to independent server lookups", () => {
  expect(
    route("invoice.paid", { customer: "cus_123", livemode: false }),
  ).toEqual({ field: "customer", value: "cus_123" });
  expect(
    route("customer.subscription.deleted", {
      customer: "cus_123",
      livemode: true,
    }),
  ).toBeNull();
  expect(
    route("charge.dispute.created", {
      object: "dispute",
      charge: "ch_123",
      livemode: false,
    }),
  ).toEqual({ field: "charge", value: "ch_123" });
  expect(
    route("charge.dispute.created", {
      object: "dispute",
      charge: "../",
      livemode: false,
    }),
  ).toBeNull();
  expect(route("customer.updated", obj)).toBeNull();
});
it("keeps other households out of reconciliation", () => {
  const r = {
    session_id: "cs_test_ABC",
    intent_id: "i",
    profile_id: "a",
    parent_id: "p",
    plan: "Foundation",
    cadence: "month",
    created_at: "",
  };
  expect(isPermitted(r, ["p"])).toBe(true);
  expect(isPermitted(r, ["other"])).toBe(false);
  expect(isPermitted({ ...r, session_id: null }, ["p"])).toBe(false);
});
