import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, page, baseURL }) => {
  if (!baseURL) throw new Error("An explicit public test origin is required");
  const origin = new URL(baseURL);
  const local = origin.protocol === "http:" && origin.hostname === "127.0.0.1";
  const preview = origin.protocol === "https:" && !origin.port &&
    /^[a-z0-9-]+\.repformed\.pages\.dev$/.test(origin.hostname);
  if ((!local && !preview) || origin.username || origin.password)
    throw new Error("Only loopback or an explicit Repformed preview is permitted");
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin.origin &&
    route.request().method() === "GET" ? route.continue() : route.abort(),
  );
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { publicSmoothScroll: log });
    const intoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      if (typeof options === "object" && options.behavior === "smooth")
        log.push("scrollIntoView");
      return intoView.call(this, options);
    };
  });
});

for (const width of [390, 1440]) {
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    test(`Home demo, package and guide keyboard journey ${width} ${reducedMotion}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion });
      await page.goto("/#home");
      const hero = page.locator(".hero-copy");
      const demo = hero.getByRole("link", { name: "Try the free demo", exact: true });
      await expect(demo).toBeVisible();
      for (let i = 0; i < 50; i++) {
        await page.keyboard.press("Tab");
        if (await demo.evaluate((link) => link === document.activeElement)) break;
      }
      await expect(demo).toBeFocused();
      const before = await page.evaluate(() => history.length);
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/#demo$/);
      const demoTitle = page.getByRole("heading", {
        name: "Explore fictional practice.", exact: true, level: 1,
      });
      await expect(demoTitle).toBeFocused();
      expect(await page.evaluate(() => history.length)).toBe(before + 1);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Open learning example", exact: true })).toBeFocused();
      if (reducedMotion === "reduce")
        expect(await page.evaluate(() => Reflect.get(window, "publicSmoothScroll"))).toEqual([]);

      await page.goBack();
      await expect(page).toHaveURL(/#home$/);
      await expect(demo).toBeVisible();
      await hero.getByRole("link", { name: "Compare packages", exact: true }).press("Enter");
      await expect(page).toHaveURL(/#membership$/);
      await expect(page.locator(".proposed-package")).toHaveCount(4);
      await page.goBack();
      await expect(page).toHaveURL(/#home$/);
      const desktop = page.getByRole("navigation", { name: "Main navigation", exact: true });
      const mobile = page.getByRole("navigation", { name: "Mobile navigation", exact: true });
      if (!(await desktop.isVisible()))
        await page.getByRole("button", { name: "Open navigation", exact: true }).press("Enter");
      const nav = await desktop.isVisible() ? desktop : mobile;
      await nav.getByRole("link", { name: "Free Guides", exact: true }).press("Enter");
      await expect(page).toHaveURL(/\/learn\/$/);
      await expect(page.getByRole("heading", { name: "Free Football Guides", level: 1, exact: true })).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/#home$/);
    });
  }
}
