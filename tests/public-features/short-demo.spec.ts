import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Short phone keeps the lesson button visible even with the diagram heading on two lines", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#demo");
  const start = page.getByRole("button", { name: "Start the free lesson" });
  await expect(start).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // WebKit wraps the heading on this viewport. Reproduce that wrap in Chromium.
  const title = page.locator(".learning-example h2");
  await expect(title).toBeVisible();
  await title.evaluate((heading) => {
    heading.style.maxWidth = "14ch";
  });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.click();
  await expect(
    page.getByRole("button", { name: "Try the sample question" }),
  ).toBeVisible();
});
