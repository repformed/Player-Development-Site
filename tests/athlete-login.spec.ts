import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { athleteSetup } from "../backend/functions/_shared/athleteLogin";
test("fictional username submits the same sign-in data as parent setup without using any external service", async ({
  context,
  page,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  if (new URL(origin).hostname !== "127.0.0.1")
    throw Error("Local fixture only");
  const pass = randomUUID();
  const saved = await athleteSetup("Fixture-01", pass);
  let requests = 0,
    match = false;
  await context.route("**/*", async (r) => {
    const url = new URL(r.request().url());
    if (url.origin === origin) {
      if (url.pathname.endsWith("/content-config.json"))
        return r.fulfill({
          json: {
            enabled: true,
            url: "https://separate-demo.supabase.co",
            publishableKey: "sb_publishable_fixture_only",
            membersEnabled: true,
            membersSignupEnabled: false,
          },
        });
      return r.continue();
    }
    if (
      url.origin === "https://separate-demo.supabase.co" &&
      url.pathname === "/auth/v1/token" &&
      url.searchParams.get("grant_type") === "password"
    ) {
      const sent = r.request().postDataJSON();
      match =
        !!saved &&
        sent.email === saved.email &&
        sent.password === saved.password;
      requests++;
      return r.fulfill({
        status: 400,
        json: {
          error: "invalid_grant",
          message: "End of isolated request check",
        },
      });
    }
    return r.fulfill({ json: [] });
  });
  await page.goto("./#account");
  await page.getByLabel("Email or athlete username").fill("Fixture-01");
  await page.locator('input[autocomplete="current-password"]').fill(pass);
  await page.getByRole("button", { name: "Sign in securely" }).click();
  await expect(page.getByText(/Sign-in failed/)).toBeVisible();
  expect(requests).toBe(1);
  expect(match).toBe(true);
});
