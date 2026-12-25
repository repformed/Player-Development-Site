import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("the demo step clears the phone header before and after font loading", async ({page, baseURL}) => {
  const origin = new URL(baseURL!).origin;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/*", async route => {
    const req = route.request();
    if (req.method() !== "GET" || new URL(req.url()).origin !== origin)
      return route.abort();
    if (req.resourceType() === "font") await pending;
    return route.continue();
  });
  await page.setViewportSize({width:320,height:568});
  const step = page.locator('.learning-example [aria-current="step"]');
  const measure = async () => {
    const header = await page.locator("header").first().boundingBox();
    const box = await step.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
    expect(box!.y + box!.height).toBeLessThanOrEqual(568);
    return box!.y;
  };
  let before;
  try {
    await page.goto("./#demo",{waitUntil:"domcontentloaded"});
    await page.getByRole("button",{name:"Start the free lesson",exact:true}).press("Enter");
    await expect(step).toContainText("Read the example");
    before = await measure();
  } finally {
    release();
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  expect(Math.abs(await measure() - before)).toBeLessThan(12);
});
