export type Status = {state: "available"|"pending"|"active"|"review"; plan?: string; interval?: string; portal?: boolean};
export type Attempt = {status: Status; plan?: string; interval?: string; portal: boolean};

export function sameStatus(a: Status|null, b: Status|null) {
  return a?.state === b?.state && a?.plan === b?.plan &&
    a?.interval === b?.interval && a?.portal === b?.portal;
}

export function stillCurrent(attempt: Attempt, next: Status|null) {
  return !!next && (sameStatus(attempt.status, next) ||
    (!attempt.portal && attempt.status.state === "available" &&
      next.state === "pending" && next.plan === attempt.plan &&
      next.interval === attempt.interval && !next.portal));
}

export function stripeDestination(raw: string, portal: boolean) {
  const u = new URL(raw);
  const origin = portal ? "https://billing.stripe.com" : "https://checkout.stripe.com";
  if (u.protocol !== "https:" || u.origin !== origin || u.username || u.password)
    throw Error("Unexpected payment destination");
  return u.href;
}

const key = "repformed.parent-return";
export function rememberAthlete(owner: string, profile: string) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({owner, profile, time:Date.now()}));
  } catch { /* Without tab storage the family roster remains available. */ }
}

export function takeAthlete(owner: string, players: {owner_id:string; id:string}[]) {
  try {
    const raw = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    if (!raw) return;
    const saved = JSON.parse(raw);
    const age = Date.now() - saved.time;
    if (saved.owner === owner && age >= 0 && age < 3600000 &&
        players.some(p => p.owner_id === owner && p.id === saved.profile)) return String(saved.profile);
  } catch { /* An invalid marker never selects a profile. */ }
}
