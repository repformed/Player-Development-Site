import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";
test("The same play arrow stays visible in the lesson and quiz", async ({page, context}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./#demo");
  const panel = page.locator(".learning-example");
  for (const name of ["Open learning example", "Try the sample question"]) {
    await panel.getByRole("button", { name }).press("Enter");
    const arrow = panel.getByRole("img", { name: /circle marked P/ });
    await expect(arrow).toBeInViewport({ ratio: 1 });
    await expect(arrow.locator("text")).toHaveText("P");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});
