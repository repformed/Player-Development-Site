import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("The decorative video waits for the football portrait", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const clips: string[] = [];
  page.on("request", (request) => {
    if (/training-loop\.(mp4|webm)/.test(request.url()))
      clips.push(request.url());
  });
  await page.route("**/assets/solo-football.webp", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto("./", { waitUntil: "domcontentloaded" });
    await expect(page.locator(".hero .training-poster")).toBeAttached();
    await expect(
      page.getByRole("link", { name: "Try the free demo" }).first(),
    ).toBeVisible();
    await expect(page.locator(".hero-training-video")).toHaveCount(0);
    expect(clips).toHaveLength(0);
  } finally {
    release();
  }
  await expect(page.locator(".hero-training-video")).toHaveClass(/is-playing/);
  expect(clips.length).toBeGreaterThan(0);
});
