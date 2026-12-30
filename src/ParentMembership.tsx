import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PACKAGE_PROPOSALS } from "./packageProposals";
import { watchDashboard } from "./dashboardRefresh";
import { withProgressDeadline } from "./progressDeadline";

type Status = {state: "available"|"pending"|"active"|"review"; plan?: string; interval?: string; portal?: boolean};

export function ParentMembership({client, profile, onVerified}: {
  client: SupabaseClient; profile: string; onVerified: (name: string) => void;
}) {
  const [status, setStatus] = useState<Status|null>(null);
  const [selection, choose] = useState(0);
  const [annual, setAnnual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController|null>(null);
  useEffect(() => {
    if (window.location.origin !== "https://repformed.com") return;
    function update(value: Status|null) {
      const valid = value && (value.state === "available" ||
        (["active","pending","review"].includes(value.state) &&
        PACKAGE_PROPOSALS.some(p => p.name === value.plan) &&
        (value.interval === "month" || value.interval === "year")));
      setStatus(valid ? value : null);
      onVerified(valid && value?.state === "active" ? value.plan! : "");
      if (!valid) request.current?.abort();
    }
    const stop = watchDashboard(
      signal => client.rpc("rf_parent_billing_status", {profile}).abortSignal(signal),
      result => update(result.error ? null : result.data), () => update(null));
    return () => { stop(); request.current?.abort(); };
  }, [client, profile, onVerified]);

  if (!status) return null;
  const available = status.state === "available";
  const plan = available ? PACKAGE_PROPOSALS[selection].name : status.plan;
  const interval = available ? (annual ? "year" : "month") : status.interval;
  const portal = status.portal === true && !available && status.state !== "pending";
  async function proceed() {
    if (request.current || (!available && !portal && status?.state !== "pending")) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const body = portal ? {mode:"portal", profile} : {mode:"checkout", profile, plan, interval};
      const result = await withProgressDeadline(controller,
        client.functions.invoke("repformed-member-checkout", {body, signal: controller.signal}));
      if (result.error || typeof result.data?.url !== "string") throw Error();
      const target = new URL(result.data.url);
      if (target.origin !== (portal ? "https://billing.stripe.com" : "https://checkout.stripe.com")
        || target.username || target.password || controller.signal.aborted) throw Error();
      window.location.assign(target.href);
    } catch {
      setError("Could not open Stripe. Check your membership before trying again.");
    } finally {
      request.current = null;
      setBusy(false);
    }
  }
  return <fieldset disabled={busy}>
    <legend>Membership</legend>
    {available ? <>
      <label>Billing cycle <select value={interval} onChange={e => setAnnual(e.target.value === "year")}>
        <option value="month">Monthly</option><option value="year">Annual</option>
      </select></label>
      <label>Package <select value={selection} onChange={e => choose(Number(e.target.value))}>
        {PACKAGE_PROPOSALS.map((p,i) => <option key={p.id} value={i}>{p.name} · ${annual ? p.annual : p.monthly}/{interval}</option>)}
      </select></label>
      <p>Renews automatically. Review taxes and the total on Stripe before paying.</p>
    </> : <p role="status">{plan} · {interval === "year" ? "Annual" : "Monthly"} · {status.state === "active" ? "Active" :
      status.state === "pending" ? "Waiting for payment confirmation" : "Contact support about this membership"}</p>}
    {(available || portal || status.state === "pending") && <button type="button" onClick={proceed}>
      {busy ? "Opening Stripe…" : portal ? "Manage billing" : available ? "Review on Stripe" : "Resume checkout"}
    </button>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
