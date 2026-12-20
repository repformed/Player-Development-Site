import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("The football portrait stays in frame alongside the playing clip", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("./");
  const video = page.locator(".hero-training-video");
  const still = page.locator(".hero .training-poster");
  await expect(video).toHaveClass(/is-playing/);
  await still.evaluate((photo: HTMLImageElement) => photo.decode());
  for (const width of [320, 390, 700, 701, 820, 1366]) {
    await page.setViewportSize({
      width,
      height: width === 320 ? 568 : width === 700 ? 390 : 768,
    });
    await expect(video).toHaveCSS("mask-image", /linear-gradient/);
    const helmet = await still.evaluate((photo: HTMLImageElement) => {
      const { width, height } = photo.getBoundingClientRect();
      const offset = getComputedStyle(photo).objectPosition.split(" ")[1];
      const rendered = Math.max(
        height,
        (width * photo.naturalHeight) / photo.naturalWidth,
      );
      // On this licensed portrait the helmet spans 40–50% of the source height.
      const top = ((height - rendered) * parseFloat(offset)) / 100;
      return top + 0.4 * rendered >= 0 && top + 0.5 * rendered <= height;
    });
    expect(helmet, "Helmet crop at " + width).toBe(true);
  }
});
