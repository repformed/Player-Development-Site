import { expect, it } from "vitest";
import { completedPurchase } from "../backend/functions/athlete-test-checkout/completion";
import { sessionParams } from "../backend/functions/athlete-test-checkout/policy";
import snapshot from "./sandboxReceipt.fixture.json";

// Synthetic variations of a redacted receipt. The eight amounts and taxes
// are independent sandbox examples, never a tax rate used for checkout.
const examples = [
  ["Foundation", "foundation", "month", 999, 82],
  ["Foundation", "foundation", "year", 9900, 817],
  ["Fundamentals", "fundamentals", "month", 1999, 165],
  ["Fundamentals", "fundamentals", "year", 19900, 1642],
  ["Position Development", "position-development", "month", 3999, 330],
  ["Position Development", "position-development", "year", 39900, 3292],
  ["Elite Coaching", "elite-coaching", "month", 6999, 577],
  ["Elite Coaching", "elite-coaching", "year", 69900, 5767],
] as const;
for (const [plan, tier, interval, amount, tax] of examples) {
  it(
    "binds only the paid " +
      plan +
      " " +
      interval +
      " purchase to its reservation",
    () => {
      const profile = "91000000-0000-4000-8000-000000000001";
      const parent = "91000000-0000-4000-8000-000000000002";
      const intent = "91000000-0000-4000-8000-000000000003";
      const params = sessionParams({ profile, plan, interval }, parent);
      expect(params.line_items[0].price_data.unit_amount).toBe(amount);
      const metadata = { ...params.metadata, intent };
      const sub = structuredClone(snapshot);
      const i = sub.latest_invoice;
      const now = i.status_transitions.paid_at;
      const row = {
        parent_id: parent,
        profile_id: profile,
        intent_id: intent,
        session_id: "cs_test_example",
        plan,
        cadence: interval,
        created_at: new Date((now - 30) * 1000).toISOString(),
      };
      const session = {
        ...params,
        metadata,
        id: row.session_id,
        object: "checkout.session",
        status: "complete",
        payment_status: "paid",
        currency: "usd",
        livemode: false,
        amount_subtotal: amount,
        amount_total: amount + tax,
        automatic_tax: { enabled: true, status: "complete" },
        customer: sub.customer,
        subscription: sub.id,
        invoice: i.id,
      };
      const item = sub.items.data[0];
      const line = i.lines.data[0];
      Object.assign(sub.metadata, metadata);
      Object.assign(i.parent.subscription_details.metadata, metadata);
      item.price.unit_amount = amount;
      item.price.recurring.interval = interval;
      if (interval === "year")
        line.period.end = item.current_period_end = now + 365 * 86400;
      line.amount = i.subtotal = i.total_excluding_tax = amount;
      i.total_taxes[0].amount = tax;
      i.total = i.amount_paid = i.amount_due = amount + tax;
      const payment = i.payments.data[0];
      const pi = payment.payment.payment_intent;
      payment.amount_paid = payment.amount_requested = i.total;
      pi.amount = pi.amount_received = i.total;
      pi.latest_charge.amount = pi.latest_charge.amount_captured = i.total;
      expect(completedPurchase(row, session, sub, now)).toMatchObject({
        profile,
        tier,
        intent,
        session: row.session_id,
        expiresAt: line.period.end,
      });
      for (const diff of [
        { livemode: true },
        { id: "cs_test_other" },
        { status: "open" },
        { payment_status: "unpaid" },
        { customer: "cus_other" },
        { subscription: "sub_other" },
        { invoice: "in_other" },
        { metadata: { ...metadata, intent: "different" } },
        { amount_total: amount },
        { amount_subtotal: amount - 1 },
        { automatic_tax: { enabled: true, status: "failed" } },
      ])
        expect(
          completedPurchase(row, { ...session, ...diff }, sub, now),
        ).toBeNull();
      for (const diff of [
        { parent_id: "another" },
        { profile_id: parent },
        { session_id: null },
        { intent_id: "different" },
        { created_at: new Date((now + 120) * 1000).toISOString() },
      ])
        expect(
          completedPurchase({ ...row, ...diff }, session, sub, now),
        ).toBeNull();
      expect(
        completedPurchase(
          row,
          session,
          { ...sub, metadata: { ...metadata, intent: "old" } },
          now,
        ),
      ).toBeNull();
      Object.assign(i.parent.subscription_details.metadata, { intent: "old" });
      expect(completedPurchase(row, session, sub, now)).toBeNull();
    },
  );
}
