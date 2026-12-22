import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

for (const width of [320, 390, 1280]) {
  test(`Fictional practice shortcut follows the selected athlete at ${width}px`, async ({ page, context }) => {
    await disableBackend(context);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: width === 320 ? 568 : 810 });
    await page.goto("./#demo");
    for (const [name, action] of [["Avery", "Guide and record practice"], ["Morgan", "Start sample workout"]]) {
      if (name === "Morgan") await page.getByRole("button", { name: "Solo athlete", exact: true }).click();
      await page.getByRole("button", { name: "Preview " + name + "’s practice" }).press("Enter");
      const title = page.getByRole("heading", { name: "Next illustrative session · " + name });
      await expect(title).toBeFocused();
      await expect(page.locator(".demo-drill-list li").first()).toBeVisible();
      await expect(title).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("button", { name: action, exact: true })).toBeInViewport();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page).toHaveURL(/#demo$/);
    }
  });
}

test("Returning to a checked question never scrolls back to the old feedback", async ({ context, page }) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./#demo-lesson");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await click("Try the sample question");
  await page.getByRole("radio", { name: "A player’s planned movement" }).check();
  await click("Check example answer");
  await click("See the example week");
  await click("Back to sample question");
  const title = page.getByRole("heading", { name: "Sample question" });
  await expect(title).toBeFocused();
  // The pointer feedback scroll waits 450 ms to avoid intercepting double taps.
  await page.waitForTimeout(650);
  await expect(title).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".learning-example-steps [aria-current]")).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".demo-strip")).toHaveCSS("font-size", "14px");
});
