// Keep the existing username sign-in format identical on creation and resets.
// Supabase Auth still performs its own password storage and verification.
export async function athleteLogin(username: string, password: string) {
  const bytes = new TextEncoder().encode("repformed-athlete-v1:" + password);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return {
    email: username.trim().toLowerCase() + "@athletes.repformed.invalid",
    password:
      "Rf1!" +
      Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join(""),
  };
}

export function memberLogin(identifier: string, password: string) {
  const email = identifier.trim();
  return email.includes("@")
    ? { email, password }
    : athleteLogin(email, password);
}

export const athleteSetupHint =
  "Use a 3–30 character username and a 12–72 character password.";

export function athleteSetup(username: unknown, password: unknown) {
  if (
    typeof username !== "string" ||
    !/^[a-z0-9][a-z0-9_.-]{2,29}$/i.test(username.trim()) ||
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 72
  )
    return null;
  return athleteLogin(username, password);
}
