import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test.beforeEach(async ({ context, page }) => {
  await disableBackend(context);
  await page.emulateMedia({ reducedMotion: "no-preference" });
});

test("compatible browsers play the smaller clip without fetching MP4", async ({
  page,
}) => {
  const mp4: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/training-loop.mp4")) mp4.push(r.url());
  });
  await page.goto("./");
  const video = page.locator(".hero-training-video");
  await expect(video).toHaveClass(/is-playing/);
  const source = await video.evaluate((el: HTMLVideoElement) =>
    el.canPlayType('video/webm; codecs="vp9"') ? el.currentSrc : null,
  );
  if (source) {
    expect(source).toMatch(/training-loop\.webm$/);
    expect(mp4).toHaveLength(0);
  }
});

test("MP4 remains a fallback and an unsupported player keeps the football still", async ({
  context,
  page,
}) => {
  await context.route("**/media/training-loop.webm", (r) => r.abort("failed"));
  await page.goto("./");
  const still = page.locator(".hero .training-poster");
  await expect.poll(() => still.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  const supported = await page.evaluate(() =>
    document.createElement("video").canPlayType('video/mp4; codecs="avc1.640028"'),
  );
  if (supported) {
    const video = page.locator(".hero-training-video");
    await expect(video).toHaveClass(/is-playing/);
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentSrc)).toMatch(/training-loop\.mp4$/);
  } else {
    await expect(still).toBeVisible();
    await expect(page.locator(".hero-training-video.is-playing")).toHaveCount(0);
  }
});
