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
