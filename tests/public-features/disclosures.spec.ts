import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

for (const [route, selector] of [
  ["", ".home-availability, .home-package-path-footer > span"],
  ["#membership", ".proposal-price > span, .proposal-annual, .proposal-closed"],
  ["#demo", ".customer-demo .member-fineprint, .customer-demo .notice > div"],
]) {
  test(`Availability, price units and practice notes are readable on ${route || "Home"}`, async ({ context, page }) => {
    await disableBackend(context);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./" + route);
    for (const item of selector.split(", ")) {
      await expect(page.locator(item).first()).toBeVisible();
    }
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 700 });
      const checks = await page.locator(selector).evaluateAll(items =>
        items.filter(item => item.getClientRects().length).map(item =>
          parseFloat(getComputedStyle(item).fontSize) >= 14 &&
          item.getBoundingClientRect().right <= window.innerWidth + 1 &&
          item.scrollWidth <= item.clientWidth + 1,
        ),
      );
      expect(checks.length).toBeGreaterThan(0);
      expect(checks.every(Boolean)).toBe(true);
    }
  });
}
