import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("home navigation stays on one row during a delayed font load", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route(/\.woff2?$/, async (route) => {
    await hold;
    await route.continue();
  });
  const header = page.locator(".header-inner");
  const height = () => header.evaluate((el) => el.getBoundingClientRect().height);
  let firstHeight: number;
  try {
    await page.goto("./", { waitUntil: "domcontentloaded" });
    await expect(header).toBeVisible();
    firstHeight = await height();
  } finally {
    release();
  }
  await page.evaluate(() => document.fonts.ready);
  expect(firstHeight).toBeLessThan(80);
  expect(await height()).toBeCloseTo(firstHeight, 0);
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeInViewport();
});
