import { expect, test } from "@playwright/test";

test("Keyboard lesson, quiz, week and practice focus stay clear of the header", async ({
  context, page, baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", route => {
    const req = route.request();
    return req.method() === "GET" && new URL(req.url()).origin === origin
      ? route.continue() : route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/#demo");
  const enter = async (name: string) => {
    const control = page.getByRole("button", { name, exact: true });
    await control.focus();
    await page.keyboard.press("Enter");
  };
  const clear = async (selector: string) => {
    const target = page.locator(selector);
    await expect(target).toBeFocused();
    await expect.poll(() => target.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const header = document.querySelector("header")!.getBoundingClientRect();
      return rect.top >= header.bottom && rect.bottom <= innerHeight;
    })).toBe(true);
  };
  await expect(page.locator(".customer-demo h1")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Open learning example" })).toBeInViewport();
  await enter("Open learning example");
  await clear(".learning-example h3");
  await enter("Try the sample question");
  await clear(".learning-example h3");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await enter("Check example answer");
  await enter("See the example week");
  await clear(".learning-example h3");
  await enter("Explore drill-plan practice example");
  await clear("#demo-setup-label");
  await page.keyboard.press("Tab");
  await clear(".family-view-tabs button:first-child");
  await page.keyboard.press("Tab");
  await clear(".family-view-tabs button:last-child");
});
