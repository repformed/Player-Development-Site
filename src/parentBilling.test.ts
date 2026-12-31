import { describe, expect, it } from "vitest";
import { stillCurrent, stripeDestination, type Attempt } from "./parentBilling";

describe("parent membership", () => {
  const attempt: Attempt = {status:{state:"available"}, plan:"Foundation", interval:"month", portal:false};
  const pending = {state:"pending", plan:"Foundation", interval:"month"} as const;
  it("allows a checkout to acquire only its own reservation", () => {
    expect(stillCurrent(attempt, attempt.status)).toBe(true);
    expect(stillCurrent(attempt, pending)).toBe(true);
    expect(stillCurrent(attempt, {...pending, plan:"Fundamentals"})).toBe(false);
    expect(stillCurrent(attempt, {...pending, interval:"year"})).toBe(false);
  });
  it("stops late redirects after revocation, completion, or cancellation", () => {
    const active = {...pending, state:"active", portal:true} as const;
    expect(stillCurrent(attempt, null)).toBe(false);
    expect(stillCurrent(attempt, active)).toBe(false);
    expect(stillCurrent({...attempt,status:pending}, {state:"available"})).toBe(false);
    expect(stillCurrent({...attempt, portal:true, status:active}, {...active, portal:false})).toBe(false);
  });
  it("keeps the portal and checkout destinations separate", () => {
    const url = "https://checkout.stripe.com/c/pay/mock";
    expect(stripeDestination(url,false)).toBe(url);
    expect(() => stripeDestination(url,true)).toThrow();
    expect(() => stripeDestination("https://checkout.stripe.com.example.org/",false)).toThrow();
    expect(() => stripeDestination("https://example@billing.stripe.com/",true)).toThrow();
  });
});
