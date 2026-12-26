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
  await page.route(/\/assets\/main-[^/]+\.(?:js|css)$/, async route => {
    await gate;
    await route.continue();
  });
  try {
    const response = await page.goto("./", { waitUntil: "commit" });
    expect(await response!.text()).not.toMatch(/<link[^>]+rel=["']stylesheet["']/i);
    await expect(page.locator(".startup-fallback h1")).toBeVisible();
    await expect(page.locator(".startup-fallback a.startup-lesson")).toBeInViewport();
    await expect.poll(() => photos.length).toBe(1);
    const portrait = page.locator(".startup-intro .startup-portrait");
    await expect(portrait).toBeInViewport();
    await expect(portrait).toHaveAttribute("alt", "");
    await portrait.evaluate((image: HTMLImageElement) => image.decode());
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await expect(page.locator(".startup-fallback h1")).toBeInViewport();
  } finally {
    release();
  }
  await expect(page.locator(".hero .training-poster")).toBeAttached();
  await expect(page.locator(".startup-fallback")).toHaveCount(0);
  expect(photos).toHaveLength(1);
});

test("an install offer during startup waits for the visitor's choice", async ({page,context}) => {
  await disableBackend(context);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/assets\/main-[^/]+\.js$/, async route => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto("./#install", {waitUntil:"domcontentloaded"});
    await expect(page.locator(".startup-fallback h1")).toBeVisible();
    await expect(page.locator('link[href*="solo-football.webp"]')).toHaveCount(0);
    await expect(page.locator(".startup-portrait")).toHaveCount(0);
    await page.evaluate(() => {
      const offer = new Event("beforeinstallprompt");
      Object.assign(offer, {prompt: async () => undefined,
        userChoice: Promise.resolve({outcome:"dismissed"})});
      window.dispatchEvent(offer);
    });
  } finally {
    release();
  }
  await page.getByRole("button",{name:"Install app",exact:true}).click();
  await expect(page.getByText("Installation canceled. You can keep using the website.")).toBeVisible();
});

test("mobile visitors can tap the lesson in the same place as the app loads", async ({page, context}) => {
  await disableBackend(context);
  for (const [width, height] of [[320,568], [390,844], [412,823]]) {
    await page.setViewportSize({width, height});
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    const pattern = /\/assets\/index-[^/]+\.js$/;
    await page.route(pattern, async route => {
      await hold;
      await route.continue();
    });
    const lesson = page.locator(".startup-lesson");
    let before;
    try {
      await page.goto("./", {waitUntil:"commit"});
      await expect(page.locator('link#early-portrait[as="image"]')).toHaveCount(1);
      await expect(lesson).toBeInViewport();
      const photo = page.locator(".startup-intro .startup-portrait");
      await expect(photo).toBeInViewport({ timeout: 2500 });
      await photo.evaluate((image: HTMLImageElement) => image.decode());
      before = await lesson.boundingBox();
    } finally {
      release();
    }
    const demo = page.locator(".hero .actions .button").first();
    await expect(demo).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const after = await demo.boundingBox();
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(12);
    expect(Math.abs(after!.x - before!.x)).toBeLessThan(12);
    await page.unroute(pattern);
  }
});

test("the phone portrait appears while the photo and scripts are stalled", async ({page, context}) => {
  await disableBackend(context);
  await page.setViewportSize({width: 412, height: 823});
  let showPhoto!: () => void;
  let startApp!: () => void;
  const imageGate = new Promise<void>(resolve => { showPhoto = resolve; });
  const entryGate = new Promise<void>(resolve => { startApp = resolve; });
  await page.route("**/assets/solo-football.webp", async route => {
    await imageGate;
    await route.continue();
  });
  await page.route(/\/assets\/index-[^/]+\.js$/, async route => {
    await entryGate;
    await route.continue();
  });
  try {
    await page.goto("./", {waitUntil:"commit"});
    const preview = page.locator(".startup-preview");
    await expect(preview).toBeInViewport();
    await preview.evaluate((image: HTMLImageElement) => image.decode());
    await expect(preview).toHaveAttribute("alt", "");
    const before = await preview.boundingBox();
    const lesson = page.locator(".startup-lesson");
    const target = await lesson.boundingBox();
    showPhoto();
    await expect(preview).toHaveCount(0);
    const full = page.locator(".startup-portrait");
    await expect(full).toHaveAttribute("src", /solo-football\.webp$/);
    expect(await full.boundingBox()).toEqual(before);
    expect(await lesson.boundingBox()).toEqual(target);
  } finally {
    showPhoto();
    startApp();
  }
  await expect(page.locator(".hero .training-poster")).toBeVisible();
});
