type LoginRecord = {
  id: string;
  aud: string;
  role?: string;
  email_confirmed_at?: string;
  last_sign_in_at?: string;
  banned_until?: string;
  deleted_at?: string;
  is_anonymous?: boolean;
  identities?: {provider: string; user_id: string}[];
};

// A training link alone can point to a database-only fixture.
// Require evidence of a real sign-in before starting a sandbox subscription.
export function athleteSignedIn(id: string, user: LoginRecord | null, now: number) {
  if (!id || !user || user.id !== id || user.aud !== "authenticated" ||
      user.role !== "authenticated" || user.deleted_at || user.is_anonymous ||
      !user.email_confirmed_at || !user.last_sign_in_at) return false;
  if (user.banned_until && !(Date.parse(user.banned_until) <= now)) return false;
  const confirmed = Date.parse(user.email_confirmed_at);
  const signedIn = Date.parse(user.last_sign_in_at);
  return confirmed <= now && signedIn <= now &&
    user.identities?.some(i => i.provider === "email" && i.user_id === id) === true;
}
