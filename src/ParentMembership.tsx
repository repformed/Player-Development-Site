import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PACKAGE_PROPOSALS } from "./packageProposals";
import { watchDashboard } from "./dashboardRefresh";
import { withProgressDeadline } from "./progressDeadline";

import { rememberAthlete, sameStatus, stillCurrent, stripeDestination, type Attempt, type Status } from "./parentBilling";

export function ParentMembership({client, profile, owner, nickname, onVerified}: {
  client: SupabaseClient; profile: string; owner: string; nickname: string; onVerified: (name: string) => void;
}) {
  const [status, setStatus] = useState<Status|null>(null);
  const [selection, choose] = useState(0);
  const [annual, setAnnual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<(Attempt & {controller: AbortController})|null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (window.location.origin !== "https://repformed.com") return;
    let last: Status|null = null;
    function update(value: Status|null, unavailable = false) {
      const valid = value && (value.state === "available" ||
        (["active","pending","review"].includes(value.state) &&
        PACKAGE_PROPOSALS.some(p => p.name === value.plan) &&
        (value.interval === "month" || value.interval === "year")));
      const next = valid ? value : null;
      setFailed(unavailable || (!!value && !valid));
      if (!sameStatus(last, next)) setError("");
      last = next;
      if (request.current && !stillCurrent(request.current, next)) {
        request.current.controller.abort();
        request.current = null;
        setBusy(false);
      }
      setStatus(next);
      onVerified(next?.state === "active" ? next.plan! : "");
    }
    const stop = watchDashboard(
      signal => client.rpc("rf_parent_billing_status", {profile}).abortSignal(signal),
      result => update(result.error ? null : result.data, !!result.error), () => update(null, true));
    return () => { stop(); request.current?.controller.abort(); request.current = null; };
  }, [client, profile, onVerified, retry]);

  if (failed) return <p role="status">Could not check membership for {nickname}.{" "}
    <button type="button" onClick={() => setRetry(n => n+1)}>Try again</button></p>;
  if (!status) return null;
  const available = status.state === "available";
  const plan = available ? PACKAGE_PROPOSALS[selection].name : status.plan;
  const interval = available ? (annual ? "year" : "month") : status.interval;
  const portal = status.portal === true && !available && status.state !== "pending";
  async function proceed() {
    if (!status || request.current || (!available && !portal && status?.state !== "pending")) return;
    const controller = new AbortController();
    request.current = {controller, status, plan, interval, portal};
    setBusy(true);
    setError("");
    try {
      const body = portal ? {mode:"portal", profile} : {mode:"checkout", profile, plan, interval};
      const result = await withProgressDeadline(controller,
        client.functions.invoke("repformed-member-checkout", {body, signal: controller.signal}));
      if (result.error || typeof result.data?.url !== "string") throw Error();
      const destination = stripeDestination(result.data.url, portal);
      if (controller.signal.aborted || request.current?.controller !== controller) return;
      rememberAthlete(owner, profile);
      window.location.assign(destination);
    } catch {
      if (request.current?.controller === controller) setError("Could not open Stripe. Check your membership before trying again.");
    } finally {
      if (request.current?.controller === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  return <fieldset disabled={busy}>
    <legend>Membership for {nickname}</legend>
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
