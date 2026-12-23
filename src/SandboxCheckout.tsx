import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PrivatePlayer } from "./accounts";
import { PACKAGE_PROPOSALS } from "./packageProposals";
import { origin } from "../backend/functions/athlete-test-checkout/policy";

import { sandboxDestination } from "./sandboxDestination";

export function SandboxCheckout({
  client,
  player,
}: {
  client: SupabaseClient;
  player: PrivatePlayer;
}) {
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [eligible, setEligible] = useState(false);
  const [plan, setPlan] = useState(0);
  const [annual, setAnnual] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    if (window.location.origin === origin) {
      void client.functions
        .invoke("athlete-test-checkout", {
          body: { action: "eligibility", profile: player.id },
        })
        .then(({ data, error }) => {
          if (!controller.signal.aborted) {
            setEligible(!error && data?.eligible === true);
            setStatus(error || typeof data?.eligible !== "boolean" ? "offline" : data.status ?? "");
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setEligible(false);
            setStatus("offline");
          }
        });
    }
    return () => {
      controller.abort();
      mounted.current = false;
    };
  }, [client, player.id, attempt]);
  if (window.location.origin !== origin) return null;
  if (!eligible) {
    const messages: Record<string, string> = {
      unchanged: "Test payment verified. Training is active.",
      offline: "We couldn’t check your test payment. Check your connection and try again.",
      waiting: "Waiting for Stripe to confirm your test payment.",
      activate: "Test payment verified. Training is active.",
      renew: "Test renewal verified. Your training progress is saved.",
      end: "Test access has ended.",
      closed: "Test access has ended.",
      review:
        "We couldn’t confirm your payment. Please contact support before trying again.",
    };
    return Object.hasOwn(messages, status) ? (
      <div>
        <p role="status">{messages[status]}</p>
        {["review", "offline", "waiting"].includes(status) && (
          <button type="button" className="button" onClick={() => {
            setStatus("");
            setAttempt((count) => count + 1);
          }}>
            Check payment status
          </button>
        )}
      </div>
    ) : null;
  }
  const choice = PACKAGE_PROPOSALS[plan];
  async function checkout() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await client.functions.invoke(
        "athlete-test-checkout",
        {
          body: {
            action: "checkout",
            profile: player.id,
            plan: choice.name,
            interval: annual ? "year" : "month",
          },
        },
      );
      if (!mounted.current) return;
      const destination = sandboxDestination(data?.url);
      if (error || !destination) {
        setError(
          error?.context?.status === 409
            ? "A checkout is already in progress. Select the original package and billing period to resume."
            : "Test checkout is unavailable. Try again later.",
        );
        return;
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
    <fieldset disabled={busy} style={{ minWidth: 0 }}>
      <legend>Test checkout for {player.nickname}</legend>
      <p>Fictional staging account. Use Stripe test details only.</p>
      {status === "waiting" && (
        <p role="status">A checkout is open. Select the original package and billing period to resume it.</p>
      )}
      {status === "expired" && (
        <p role="status">Your unpaid checkout expired. Choose a package to start again.</p>
      )}
      <label>
        Package
        <select value={plan} onChange={(e) => setPlan(Number(e.target.value))}>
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
      <button
        type="button"
        className="button primary"
        onClick={() => void checkout()}
      >
        {busy ? "Opening Stripe…" : "Continue to Stripe test checkout"}
      </button>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}
