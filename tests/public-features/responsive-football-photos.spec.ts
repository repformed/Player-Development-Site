import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";

for (const fallback of [false, true]) {
  test(
    fallback
      ? "Original football photos still load when smaller images are unavailable"
      : "Home downloads each smaller football photo once without the original JPEG",
    async ({ page, context }) => {
      await disableBackend(context);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const paths: string[] = [];
      page.on("request", (request) => {
        const name = new URL(request.url()).pathname.split("/").pop()!;
        if (/^(family|solo)-football\.(webp|jpg)$/.test(name)) paths.push(name);
      });
      if (fallback)
        await context.route("**/assets/*-football.webp", (route) =>
          route.abort("failed"),
        );

      await page.goto("./");
      for (const [selector, photo] of [
        [".hero .training-poster", "solo"],
        [".path-family img", "family"],
        [".path-solo img", "solo"],
      ]) {
        const image = page.locator(selector);
        await image.scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            image.evaluate((img: HTMLImageElement) =>
              img.complete && img.naturalWidth > 0
                ? new URL(img.currentSrc).pathname.split("/").pop()
                : "",
            ),
          )
          .toBe(photo + "-football." + (fallback ? "jpg" : "webp"));
      }
      if (!fallback)
        expect(paths.sort()).toEqual(["family-football.webp", "solo-football.webp"]);
      await expect(page.locator(".hero video")).toHaveCount(0);
    },
  );
}
