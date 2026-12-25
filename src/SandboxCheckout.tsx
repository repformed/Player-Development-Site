import { billingDestination } from "../backend/functions/athlete-test-checkout/portal";
import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PrivatePlayer } from "./accounts";
import { TRAINING_POSITIONS } from "./model";
import { PACKAGE_PROPOSALS } from "./packageProposals";
import { origin } from "../backend/functions/athlete-test-checkout/policy";

import { withProgressDeadline } from "./progressDeadline";
import { sandboxDestination } from "./sandboxDestination";

export function SandboxCheckout({
  client,
  player,
  onVerified,
}: {
  client: SupabaseClient;
  player: PrivatePlayer;
  onVerified?: (plan: string) => void;
}) {
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [eligible, setEligible] = useState(false);
  const [plan, setPlan] = useState(0);
  const [resuming, setResuming] = useState(false);
  const [annual, setAnnual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(false);
  const [verifiedPlan, setVerifiedPlan] = useState("");
  const [checking, setChecking] = useState(true);
  const returnKey = "repformed.checkout-return." + player.owner_id;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.location.origin !== origin) return;
    mounted.current = true;
    onVerified?.("");
    let current = true;
    const controller = new AbortController();
    async function verify() {
      try {
        const { data, error } = await withProgressDeadline(
          controller,
          client.functions.invoke("athlete-test-checkout", {
            body: { action: "eligibility", profile: player.id },
            signal: controller.signal,
          }),
        );
        if (!current) return;
        if (error || typeof data?.eligible !== "boolean") throw Error();
        const next = typeof data.status === "string" ? data.status : "";
        setResuming(false);
        setVerifiedPlan("");
        if (next === "waiting" && data.eligible && data.resume) {
          const {profile, plan, interval} = data.resume;
          const index = PACKAGE_PROPOSALS.findIndex(p => p.name === plan);
          if (profile !== player.id || index < 0 || !["month","year"].includes(interval))
            throw Error();
          setPlan(index);
          setAnnual(interval === "year");
          setResuming(true);
        }
        if (["unchanged", "activate", "renew", "shorten"].includes(next)) {
          if (data.eligible) throw Error();
          const plan = await withProgressDeadline(
            controller,
            client
              .rpc("family_progress_package", { athlete: player.id })
              .abortSignal(controller.signal),
          );
          if (!current) return;
          if (plan.error || typeof plan.data !== "string" || !plan.data.trim())
            throw Error();
          setVerifiedPlan(plan.data);
          onVerified?.(plan.data);
        }
        setStatus(next);
        setEligible(
          data.eligible && ["", "expired", "waiting", "closed"].includes(next),
        );
      } catch {
        if (current) {
          setEligible(false);
          setStatus("offline");
        }
      } finally {
        if (current) setChecking(false);
      }
    }
    void verify();
    return () => {
      current = false;
      controller.abort();
      mounted.current = false;
    };
  }, [client, player.id, attempt, onVerified]);
  useEffect(() => {
    if (checking || window.location.origin !== origin) return;
    try {
      if (sessionStorage.getItem(returnKey) !== player.id) return;
      const details = panel.current?.closest("details");
      if (details) details.open = true;
      if (panel.current) {
        panel.current.focus();
        sessionStorage.removeItem(returnKey);
      }
    } catch {
      /* Storage is optional. */
    }
  }, [checking, returnKey, player.id]);
  function openTraining() {
    try {
      sessionStorage.setItem(
        "repformed.training-selection." + player.owner_id,
        player.id,
      );
      window.location.assign("/?source=app&from=checkout#workspace");
    } catch {
      setError(
        "Allow session storage or open Dashboard and select " +
          player.nickname +
          ".",
      );
    }
  }
  async function manageBilling() {
    if (pending.current || (!verifiedPlan && status !== "payment_due")) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    try {
      const { data, error } = await withProgressDeadline(
        controller,
        client.functions.invoke("athlete-test-checkout", {
          body: { action: "billing", profile: player.id },
          signal: controller.signal,
        }),
      );
      if (!mounted.current) return;
      const destination = billingDestination(data?.url);
      if (error || !destination) throw Error();
      try {
        sessionStorage.setItem(returnKey, player.id);
      } catch {
        // Optional return hint only.
      }
      window.location.assign(destination);
    } catch {
      if (mounted.current)
        setError("Test billing is unavailable. Check payment status or contact support. Do not start another subscription.");
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function retry() {
    if (pending.current) return;
    onVerified?.("");
    setError("");
    setVerifiedPlan("");
    setChecking(true);
    setEligible(false);
    setStatus("");
    setAttempt((n) => n + 1);
  }
  if (window.location.origin !== origin) return null;
  if (checking) return <p role="status">Checking test access…</p>;
  if (!eligible) {
    const messages: Record<string, string> = {
      unchanged: "Test payment verified. Training is active.",
      payment_due: "The renewal payment didn’t go through. Training is paused. Check the invoice and update your test card in billing, then check payment status here. Your progress is saved.",
      offline:
        "We couldn’t check your test payment. Check your connection and try again.",
      waiting: "Waiting for Stripe to confirm your test payment.",
      activate: "Test payment verified. Training is active.",
      renew: "Test renewal verified. Your training progress is saved.",
      shorten: "Test training is active until the scheduled cancellation.",
      end: "Test access has ended.",
      closed: "Test access has ended.",
      login_required: "Have the athlete sign in first, then return here and check access. If they cannot sign in, contact Repformed for login help before paying.",
      review:
        "We couldn’t confirm your payment. Please contact support before trying again.",
    };
    return Object.hasOwn(messages, status) ? (
      <div ref={panel} tabIndex={-1}>
        <p role="status">{messages[status]}</p>
        {verifiedPlan && (
          <>
            <p>
              <strong>{player.nickname}</strong> · {verifiedPlan}
            </p>
            <button
              type="button"
              className="button primary"
              onClick={openTraining}
            >
              Open training for {player.nickname}
            </button>
            <button
              type="button"
              disabled={busy}
              className="button secondary"
              onClick={() => void manageBilling()}
            >
              {busy ? "Opening Stripe…" : "Manage test billing for " + player.nickname}
            </button>
            <p>View invoices, change the test card or cancel at the end of the paid period.</p>
          </>
        )}
        {status === "payment_due" && (
          <button type="button" className="button primary" disabled={busy}
            onClick={() => void manageBilling()}>
            {busy ? "Opening Stripe…" : "Review test invoice for " + player.nickname}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        {["login_required", "review", "offline", "waiting", "payment_due"].includes(status) && (
          <button type="button" className="button" disabled={busy} onClick={retry}>
            {status === "login_required" ? "Check athlete access" : "Check payment status"}
          </button>
        )}
      </div>
    ) : null;
  }
  const choice = PACKAGE_PROPOSALS[plan];
  const needsPosition =
    (choice.id === "position-development" || choice.id === "elite-coaching") &&
    !TRAINING_POSITIONS.some((position) => position === player.position);
  async function checkout() {
    if (pending.current || needsPosition) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const controller = new AbortController();
      const { data, error } = await withProgressDeadline(controller, client.functions.invoke(
        "athlete-test-checkout",
        {
          body: {
            action: "checkout",
            profile: player.id,
            plan: choice.name,
            interval: annual ? "year" : "month",
          },
          signal: controller.signal,
        },
      ));
      if (!mounted.current) return;
      const destination = sandboxDestination(data?.url);
      if (error || !destination) {
        if (error?.context?.status === 422) {
          setEligible(false);
          setStatus("login_required");
          return;
        }
        setError(
          error?.context?.status === 409
            ? "A checkout is already in progress. Select the original package and billing period to resume."
            : "Test checkout is unavailable. Try again later.",
        );
        return;
      }
      try {
        sessionStorage.setItem(returnKey, player.id);
      } catch {
        /* Optional hint only. */
      }
      window.location.assign(destination);
    } catch {
      if (mounted.current)
        setError(
          "Could not open Stripe. Check your connection and retry the same selection.",
        );
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <div ref={panel} tabIndex={-1}>
      <fieldset disabled={busy} style={{ minWidth: 0 }}>
        <legend>Test checkout for {player.nickname}</legend>
        <p>Fictional staging account. Use Stripe test details only.</p>
        {status === "waiting" && (
          <>
            <p role="status">
              {resuming ? "Your original package and billing period are selected. Resume the same checkout below."
                : "A checkout is open. Select the original package and billing period to resume it."}
            </p>
            <button type="button" className="button" disabled={busy} onClick={retry}>
              Check payment status
            </button>
          </>
        )}
        {status === "expired" && (
          <p role="status">
            Your unpaid checkout expired. Choose a package to start again.
          </p>
        )}
        <label>
          Package
          <select
            disabled={resuming}
            value={plan}
            onChange={(e) => setPlan(Number(e.target.value))}
          >
            {PACKAGE_PROPOSALS.map((item, index) => (
              <option key={item.id} value={index}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Billing period
          <select
            disabled={resuming}
            value={annual ? "year" : "month"}
            onChange={(e) => setAnnual(e.target.value === "year")}
          >
            <option value="month">Monthly</option>
            <option value="year">Annual</option>
          </select>
        </label>
        <p>
          ${annual ? choice.annual : choice.monthly} per{" "}
          {annual ? "year" : "month"} for one athlete, plus applicable tax.
        </p>
        {needsPosition && (
          <p role="status">
            {choice.name} includes position drills. Edit {player.nickname}’s
            profile and choose a football position before checkout.
          </p>
        )}
        <button
          type="button"
          className="button primary"
          disabled={needsPosition}
          onClick={() => void checkout()}
        >
          {busy ? "Opening Stripe…" : resuming ? "Resume Stripe test checkout" : "Continue to Stripe test checkout"}
        </button>
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </div>
  );
}
