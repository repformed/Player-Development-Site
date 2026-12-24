import { previewTrainingConsent } from "../backend/review/fictional-payment-consent";
import {
  decide,
  reconcile,
} from "../backend/functions/athlete-test-checkout/sync";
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
    async () => {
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
      const consent = {
        parent, profile, intent, noticeVersion: "fictional-training-v1",
        noticeDeliveredAt: now - 20, acceptedAt: now - 10,
        confirmedParent: true, currentGuardian: true, trainingConsent: true,
        revoked: false, notifiedInvoice: i.id, accountHolderNotifiedAt: now,
      };
      const preview = (change: Partial<typeof consent>) =>
        previewTrainingConsent({ ...consent, ...change }, row, session, sub, now);
      expect(preview({})).toEqual({
        status: "simulation-only", scope: "training", media: false,
      });
      expect(previewTrainingConsent(null, row, session, sub, now)).toBeNull();
      for (const change of [
        { parent: profile }, { profile: parent }, { intent: parent },
        { confirmedParent: false }, { currentGuardian: false },
        { noticeVersion: "old" }, { revoked: true }, { trainingConsent: false },
        { noticeDeliveredAt: now - 5 }, { acceptedAt: now + 1 },
        { acceptedAt: NaN }, { accountHolderNotifiedAt: now - 1 },
        { accountHolderNotifiedAt: now + 1 }, { notifiedInvoice: "in_other" },
      ]) expect(preview(change)).toBeNull();
      for (const change of [
        { livemode: true }, { payment_status: "unpaid" }, { amount_total: 0 },
      ]) expect(previewTrainingConsent(
        consent, row, { ...session, ...change }, sub, now,
      )).toBeNull();
      const paths: string[] = [];
      const read = async (path: string) => {
        paths.push(path);
        if (path.startsWith("checkout/")) return session;
        if (path.startsWith("subscriptions/")) return structuredClone(sub);
        if (path.startsWith("invoice_payments?")) return i.payments;
        throw Error("unexpected request");
      };
      const first = await reconcile(row, null, read, now);
      expect(first.action).toBe("activate");
      if (first.action !== "activate") throw Error("Activation failed");
      expect(paths).toHaveLength(3);
      const prior = first.evidence;
      const early = { ...sub, cancel_at: now + 3600 };
      const shortened = decide(row, session, early, prior, now);
      expect(shortened).toEqual({
        action: "shorten", evidence: { ...prior, expiresAt: now + 3600 },
      });
      if (shortened.action !== "shorten") throw Error("Early end ignored");
      expect(decide(row, session, early, shortened.evidence, now).action).toBe("unchanged");
      expect(decide(row, session, sub, shortened.evidence, now).action).toBe("review");
      expect(decide(row, session, sub, prior, now).action).toBe("unchanged");
      expect(
        decide(row, { ...session, status: "open" }, sub, null, now).action,
      ).toBe("waiting");
      expect(
        decide(
          row,
          { ...session, status: "expired", payment_status: "unpaid" },
          sub,
          null,
          now,
        ).action,
      ).toBe("expired");
      expect(
        decide(
          row,
          session,
          { ...sub, status: "canceled", ended_at: now },
          prior,
          now,
        ).action,
      ).toBe("end");
      for (const flags of [
        { disputed: true },
        { amount_refunded: 1 },
        { refunded: true },
      ]) {
        const copy = structuredClone(sub);
        Object.assign(
          copy.latest_invoice.payments.data[0].payment.payment_intent
            .latest_charge,
          flags,
        );
        expect(decide(row, session, copy, prior, now).action).toBe("end");
        expect(decide(row, session, copy, null, now).action).toBe("review");
      }
      const renewed = structuredClone(sub);
      const bill = renewed.latest_invoice;
      bill.billing_reason = "subscription_cycle";
      bill.id =
        bill.lines.data[0].invoice =
        bill.payments.data[0].invoice =
          "in_next";
      bill.lines.data[0].period.start =
        renewed.items.data[0].current_period_start = prior.expiresAt;
      bill.lines.data[0].period.end = renewed.items.data[0].current_period_end =
        prior.expiresAt + 28 * 86400;
      bill.status_transitions.paid_at = prior.expiresAt + 1;
      expect(
        decide(row, session, renewed, prior, prior.expiresAt + 1).action,
      ).toBe("renew");
      expect(
        decide(row, session, renewed, null, prior.expiresAt + 1).action,
      ).toBe("review");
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
