import type { Pending } from "../athlete-test-checkout/pending.ts";

export const events = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
  "invoice.paid",
  "invoice.payment_failed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "charge.refunded",
  "charge.dispute.created",
];
type Data = Record<string, unknown>;
export function route(type: string, obj: Data) {
  if (!events.includes(type) || obj.livemode !== false) return null;
  if (type.startsWith("checkout.session.")) {
    const id = obj.id;
    const meta = obj.metadata as Data | null;
    if (
      obj.object !== "checkout.session" ||
      typeof id !== "string" ||
      !/^cs_test_[a-zA-Z0-9]+$/.test(id) ||
      meta?.source !== "repformed_family_sandbox"
    )
      return null;
    return { field: "session_id", value: id } as const;
  }
  if (
    type === "charge.dispute.created" &&
    obj.object === "dispute" &&
    typeof obj.charge === "string" &&
    /^ch_[a-zA-Z0-9]+$/.test(obj.charge)
  )
    return { field: "charge", value: obj.charge } as const;
  if (
    typeof obj.customer !== "string" ||
    !/^cus_[a-zA-Z0-9]+$/.test(obj.customer)
  )
    return null;
  return { field: "customer", value: obj.customer } as const;
}

export function isPermitted(r: Pending, parents: string[]) {
  return (
    parents.includes(r.parent_id) &&
    Boolean(r.session_id) &&
    /^cs_test_[a-zA-Z0-9]+$/.test(r.session_id ?? "")
  );
}
