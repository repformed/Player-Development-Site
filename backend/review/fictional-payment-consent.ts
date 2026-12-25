// Offline design check only. Never grants access, writes a consent receipt,
// or treats payment alone as consent. No browser data or live transactions.
// The notice, choices and family link must come from trusted server records.
// Account-holder notification must be substantiated separately for the
// payment method. A paid invoice alone supplies no such evidence.
import { completedPurchase } from "../functions/athlete-test-checkout/completion.ts";

type Evidence = {
  parent: string;
  profile: string;
  intent: string;
  noticeVersion: string;
  noticeDeliveredAt: number;
  acceptedAt: number;
  confirmedParent: boolean;
  currentGuardian: boolean;
  trainingConsent: boolean;
  revoked: boolean;
  notifiedInvoice: string | null;
  accountHolderNotifiedAt: number;
};

export function previewTrainingConsent(
  evidence: Evidence | null,
  ...args: Parameters<typeof completedPurchase>
) {
  const [row, , , now] = args;
  if (!evidence || !Number.isSafeInteger(now) ||
    evidence.confirmedParent !== true || evidence.currentGuardian !== true ||
    evidence.trainingConsent !== true || evidence.revoked !== false ||
    evidence.noticeVersion !== "fictional-training-v1" ||
    !row.parent_id || evidence.parent !== row.parent_id ||
    evidence.profile !== row.profile_id || evidence.intent !== row.intent_id)
    return null;

  const paid = completedPurchase(...args);
  if (!paid || evidence.notifiedInvoice !== paid.invoice) return null;
  const times = [Date.parse(row.created_at)/1000, evidence.noticeDeliveredAt,
    evidence.acceptedAt, paid.paidAt, evidence.accountHolderNotifiedAt, now];
  if (times.some((t, i) => !Number.isFinite(t) || t <= 0 ||
    (i > 0 && t < times[i - 1])) || now >= paid.expiresAt) return null;

  return { status: "simulation-only", scope: "training", media: false } as const;
}
