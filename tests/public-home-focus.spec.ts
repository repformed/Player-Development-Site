import { test, expect, type Locator, type Page } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  if (!baseURL) throw new Error("An explicit public test origin is required");
  const allowed = new URL(baseURL);
  const loopback =
    allowed.protocol === "http:" && allowed.hostname === "127.0.0.1";
  const deployment =
    allowed.protocol === "https:" &&
    !allowed.port &&
    /^[a-z0-9-]+\.repformed\.pages\.dev$/.test(allowed.hostname);
  if (allowed.username || allowed.password || (!loopback && !deployment))
    throw new Error(
      "Only loopback or an explicit Repformed deployment origin is permitted",
    );
  await context.route("**/*", (route) => {
    const request = route.request();
    if (
      new URL(request.url()).origin !== allowed.origin ||
      request.method() !== "GET"
    )
      return route.abort();
    return route.continue();
  });
});

async function tabTo(page: Page, control: Locator) {
  await expect(control).toBeVisible();
  for (let n = 0; n < 60; n++) {
    if (await control.evaluate((e) => document.activeElement === e)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Home link was not reached by Tab");
}

for (const width of [390, 1440])
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    test(`Home keyboard destination and history ${width} ${reducedMotion}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion });
      await page.goto("/#home");
      const demo = page.getByRole("link", { name: "Try the free demo", exact: true });
      await expect(demo).toHaveAttribute("href", "#demo");
      await tabTo(page, demo);
      const initialHistory = await page.evaluate(() => history.length);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#demo$/);
      const heading = page.getByRole("heading", { name: "Explore fictional practice.", level: 1 });
      await expect(heading).toBeFocused();
      await expect(heading).toHaveAttribute("tabindex", "-1");
      await expect(heading).toBeVisible();
      expect(await page.evaluate(() => history.length)).toBe(initialHistory + 1);
      await page.goBack();
      await expect(page).toHaveURL(/#home$/);
      await expect(demo).toBeVisible();
    });

    test(`Home scroll interruption keeps package route ${width} ${reducedMotion}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion });
      await page.goto("/#home");
      const compare = page.locator(".hero").getByRole("link", { name: "Compare packages", exact: true });
      await expect(compare).toHaveAttribute("href", "#membership");
      await tabTo(page, compare);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#membership$/);
      await expect(page.locator(".proposed-package")).toHaveCount(4);
      await expect(page.getByRole("heading", {
        name: "Choose the support your athlete needs.", exact: true,
      })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/#home$/);
      await expect(compare).toBeVisible();
    });
  }
