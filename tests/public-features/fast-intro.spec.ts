import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("the public intro and hero request do not wait on the main app", async ({ page, context }) => {
  await disableBackend(context);
  await page.setViewportSize({width: 390, height: 844});
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const photos: string[] = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.endsWith("/assets/solo-football.webp"))
      photos.push(request.url());
  });
  await page.route(/\/assets\/(?:index|main)-[^/]+\.js$/, async route => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto("./", { waitUntil: "commit" });
    await expect(page.locator(".startup-fallback h1")).toBeVisible();
    await expect(page.locator(".startup-fallback a.startup-lesson")).toBeInViewport();
    await expect.poll(() => photos.length).toBe(1);
    await expect(page.locator('head link[rel="stylesheet"]:not([media="print"])')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator(".hero .training-poster")).toBeAttached();
  await expect(page.locator(".startup-fallback")).toHaveCount(0);
  expect(photos).toHaveLength(1);
});
