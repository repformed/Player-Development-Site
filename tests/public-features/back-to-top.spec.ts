import { test, expect } from "@playwright/test";
test.beforeEach(async ({ context, baseURL }) => {
  if (!baseURL) throw Error("Explicit public origin required");
  const origin = new URL(baseURL);
  if (
    !(origin.protocol === "http:" && origin.hostname === "127.0.0.1") &&
    !(
      origin.protocol === "https:" &&
      /^[a-z0-9-]+\.repformed\.pages\.dev$/.test(origin.hostname)
    )
  )
    throw Error("Unexpected test origin");
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin.origin &&
    route.request().method() === "GET"
      ? route.continue()
      : route.abort(),
  );
});
test("keyboard return focuses the Home heading and preserves its URL", async ({
  page,
}) => {
  await page.goto("/#home");
  const button = page.getByRole("button", { name: "Back to top", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page).toHaveURL(/#home$/);
  await page.keyboard.press("Tab");
  await expect(
    page.locator(".hero").getByRole("link", { name: "Try the free demo", exact: true }),
  ).toBeFocused();
});
test("reduced motion uses immediate scroll and focus before scrolling", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const events: string[] = [];
    Object.assign(window, { backTopEvents: events });
    const native = window.scrollTo.bind(window);
    window.scrollTo = ((options: ScrollToOptions | number, y?: number) => {
      if (typeof options === "number") {
        native(options, y ?? 0);
        return;
      }
      if (options.top === 0) {
        events.push(document.activeElement?.matches("main.home h1") ? "focused" : "unfocused");
        events.push(options.behavior || "");
      }
      native(options);
    }) as typeof window.scrollTo;
  });
  await page.goto("/#home");
  await page.getByRole("button", { name: "Back to top", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  expect(
    await page.evaluate(() => Reflect.get(window, "backTopEvents")),
  ).toEqual(["focused", "auto"]);
});
test("repeated use after route interruption does not change history or leave stale focus", async ({
  page,
}) => {
  await page.goto("/#home");
  await page.getByRole("button", { name: "Back to top", exact: true }).click();
  await page
    .getByRole("link", { name: "Compare packages", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/#membership$/);
  await page.goBack();
  await expect(page).toHaveURL(/#home$/);
  const button = page.getByRole("button", { name: "Back to top", exact: true });
  await button.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await page.goForward();
  await expect(page).toHaveURL(/#membership$/);
});
test("missing decorative image keeps a named usable control without horizontal overflow", async ({
  page,
}) => {
  await page.route("**/features/back-to-top.svg", (r) => r.abort());
  await page.goto("/#home");
  const button = page.getByRole("button", { name: "Back to top", exact: true });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Back to top keeps all lines of the phone headline below the sticky bar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#home");
  const back = page.getByRole("button", { name: "Back to top", exact: true });
  await back.scrollIntoViewIfNeeded();
  await back.press("Enter");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeFocused();
  await expect.poll(() => heading.evaluate(el =>
    window.scrollY < 1 &&
    el.getBoundingClientRect().top >= document.querySelector("header")!.getBoundingClientRect().bottom
  )).toBe(true);
});

test("Home and the demo stay usable without a separate back-to-top download", async ({ page }) => {
  const requested: string[] = [];
  await page.route(/\/(?:assets\/BackToTop-[\w-]+\.(?:js|css)|features\/back-to-top\.svg)$/, route => {
    requested.push(route.request().url());
    return route.abort();
  });
  await page.goto("/#home");
  const back = page.getByRole("button", { name: "Back to top", exact: true });
  await expect(back).toBeVisible();
  await expect(back.locator('svg[aria-hidden="true"]')).toHaveCount(1);
  await back.press("Enter");
  await expect(page.locator("main.home h1")).toBeFocused();
  await page.locator(".hero a[href='#demo']").click();
  await expect(page.locator("main.family-demo h1")).toBeVisible();
  expect(requested).toEqual([]);
});
