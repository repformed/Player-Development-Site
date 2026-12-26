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
  await context.route(/\/media\/(?:phone\/)?training-loop\.webm$/, (r) => r.abort("failed"));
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

for (const width of [390, 640, 641, 1280]) {
  test(`The ${width}px player downloads only the matching loop even after rotation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const clips = new Set<string>();
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (/training-loop\.(webm|mp4)$/.test(path)) clips.add(path);
    });
    await page.goto("./");
    const video = page.locator(".hero-training-video");
    await expect(video).toHaveClass(/is-playing/);
    await expect(video).toHaveJSProperty("videoWidth", width <= 640 ? 640 : 1080);
    await expect(video).toHaveJSProperty("videoHeight", width <= 640 ? 800 : 1350);
    const original = await video.evaluate((el: HTMLVideoElement) => el.currentSrc);
    expect(original.includes("/media/phone/")).toBe(width <= 640);
    await page.setViewportSize({ width: width > 640 ? 390 : 844, height: 640 });
    await expect(video).toHaveClass(/is-playing/);
    await expect(video).toHaveJSProperty("currentSrc", original);
    expect([...clips]).toEqual([new URL(original).pathname]);
  });
}

for (const connection of [undefined, { downlink: 0 }]) {
  test(`Phone waits for Play with ${connection ? "zero downlink" : "no connection API"}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(value => {
      Object.defineProperty(navigator, "connection", { configurable: true, value });
    }, connection);
    const clips = new Set<string>();
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      if (/training-loop\.(webm|mp4)$/.test(path)) clips.add(path);
    });
    await page.goto("./");
    const play = page.getByRole("button", { name: "Play background video" });
    await expect(play).toBeVisible();
    await page.locator(".training-poster").evaluate((img: HTMLImageElement) => img.decode());
    await expect(page.locator(".hero-training-video")).toHaveCount(0);
    expect([...clips]).toEqual([]);
    await play.click();
    const film = page.locator(".hero-training-video");
    await expect(film).toHaveClass(/is-playing/);
    const source = await film.evaluate((el: HTMLVideoElement) => el.currentSrc);
    expect([...clips]).toEqual([new URL(source).pathname]);
    await page.getByRole("button", { name: "Pause background video" }).click();
    await expect(film).toHaveJSProperty("paused", true);
  });
}
