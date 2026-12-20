import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Each training step number stays on one line as the cards shrink", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  const numbers = page.locator(".training-principles > div > span");
  await expect(numbers).toHaveText(["01", "02", "03"]);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1180, 1024, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const lines = await numbers.evaluateAll((elements) =>
      elements.map((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set(Array.from(range.getClientRects(), (r) => r.top)).size;
      }),
    );
    expect.soft(lines, "Step number lines at " + width).toEqual([1, 1, 1]);
  }
});

test("Small phones show the complete demo button and a football still when motion is reduced", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./");
  const still = page.locator(".hero .training-poster");
  await expect(still).toHaveAttribute("src", /solo-football\.jpg$/);
  await expect.poll(() => still.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.hero a[href="#demo"]')).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".hero video")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
