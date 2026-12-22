import { expect, test, type Locator } from "@playwright/test";

test.use({ hasTouch: true, serviceWorkers: "block" });

for (const [width, height, method] of [
  [320, 568, "tap"],
  [320, 568, "keyboard"],
  [390, 844, "tap"],
  [820, 1180, "tap"],
  [1440, 900, "keyboard"],
] as const) {
  test(`Demo progress, heading and position invitation stay visible at ${width}px by ${method}`, async ({
    page,
    context,
    baseURL,
  }) => {
    const origin = new URL(baseURL!).origin;
    await context.route("**/*", (route) => {
      const request = route.request();
      return request.method() === "GET" &&
        new URL(request.url()).origin === origin
        ? route.continue()
        : route.abort();
    });
    await page.setViewportSize({ width, height });
    await page.goto("./#demo");
    const demo = page.locator(".learning-example");
    const button = (name: string) =>
      demo.getByRole("button", { name, exact: true });
    const activate = async (control: Locator) => {
      if (method === "tap") await control.tap();
      else await control.press("Enter");
    };
    const checkStep = async (label: string) => {
      const current = demo.locator('[aria-current="step"]');
      const heading = demo.getByRole("heading", { level: 3 });
      await expect(current).toContainText(label);
      await expect(heading).toBeFocused();
      const header = await page.locator("header").first().boundingBox();
      const step = await current.boundingBox();
      const title = await heading.boundingBox();
      expect(step!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
      expect(title!.y).toBeGreaterThan(step!.y + step!.height);
      expect(title!.y + title!.height).toBeLessThanOrEqual(height);
    };

    await activate(button("Start the free lesson"));
    await page.evaluate(() => document.fonts.ready);
    await checkStep("Read the example");
    const invitation = demo.locator("summary");
    const question = button("Try the sample question");
    await expect(invitation).toHaveText("See 11 position examples");
    await expect(invitation).toBeInViewport({ ratio: 1 });
    await expect(question).toBeInViewport({ ratio: 1 });
    const box = await invitation.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(
      (await question.boundingBox())!.y,
    );
    if (method === "keyboard") {
      await page.keyboard.press("Tab");
      await expect(invitation).toBeFocused();
    }
    await activate(invitation);
    await expect(demo.locator("dt:visible")).toHaveCount(11);
    await activate(invitation);
    await activate(question);
    await checkStep("Try a question");
    const answer = demo.getByRole("radio", {
      name: "A player’s planned movement",
    });
    if (method === "tap") await answer.tap();
    else await answer.press("Space");
    await activate(button("Check example answer"));
    await activate(button("See the example week"));
    await checkStep("See the weekly pattern");
    await activate(button("Back to sample question"));
    await checkStep("Try a question");
    await activate(button("Back to example lesson"));
    await checkStep("Read the example");
  });
}
