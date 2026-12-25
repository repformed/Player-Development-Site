import { type selection } from "./policy.ts";

export type Pending = {
  profile_id: string;
  parent_id: string;
  plan: string;
  cadence: string;
  intent_id: string;
  created_at: string;
  session_id: string | null;
};
type Choice = NonNullable<ReturnType<typeof selection>>;
export function checkoutAction(
  row: Pending,
  choice: Choice,
  parent: string,
  now: number,
) {
  if (
    !row.intent_id || row.profile_id !== choice.profile ||
    row.parent_id !== parent
  ) {
    return { kind: "hold" } as const;
  }
  const same = row.plan === choice.plan && row.cadence === choice.interval;
  if (row.session_id) {
    return /^cs_test_[a-zA-Z0-9]+$/.test(row.session_id)
      ? { kind: "lookup", id: row.session_id, same } as const
      : { kind: "hold" } as const;
  }
  const age = now - Date.parse(row.created_at);
  // Fail closed if a crash left a request with an uncertain provider outcome.
  // Stop well before Stripe may prune an idempotency key.
  if (!same || !Number.isFinite(age) || age < -60_000 || age >= 23 * 3600_000) {
    return { kind: "hold" } as const;
  }
  return { kind: "create", key: "rf-sandbox-" + row.intent_id, same } as const;
}

export function matchesSession(row: Pending, session: {
  id: string;
  livemode: boolean;
  mode: string;
  client_reference_id: string | null;
  metadata: Record<string, string> | null;
  automatic_tax: { enabled: boolean };
}) {
  const m = session.metadata;
  return /^cs_test_[a-zA-Z0-9]+$/.test(session.id) &&
    (!row.session_id || session.id === row.session_id) &&
    session.livemode === false &&
    session.mode === "subscription" && session.automatic_tax.enabled === true &&
    session.client_reference_id === row.profile_id &&
    m?.source === "repformed_family_sandbox" &&
    m.intent === row.intent_id && m.parent === row.parent_id &&
    m.profile === row.profile_id &&
    m.plan === row.plan && m.interval === row.cadence;
}
