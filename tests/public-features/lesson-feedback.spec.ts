import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route("**/*", (route) => {
    const request = route.request();
    return request.method() === "GET" &&
      new URL(request.url()).origin === origin
      ? route.continue()
      : route.abort();
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const [width, height] of [
  [320, 568],
  [375, 667],
  [390, 844],
  [1440, 900],
]) {
  test(`Quiz feedback is visible after checking either answer at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("./#demo");
    await page.getByRole("button", { name: "Start the free lesson" }).click();
    await page.getByRole("button", { name: "Try the sample question" }).click();
    const check = page.getByRole("button", { name: "Check example answer" });
    const week = page.getByRole("button", { name: "See the example week" });
    const feedback = page.locator(".learning-example [role=status]");
    for (const [choice, response, correct] of [
      ["A guaranteed result of the play", "choose another answer", false],
      ["A player’s planned movement", "That matches this example", true],
    ] as const) {
      await page.getByRole("radio", { name: choice }).check();
      await expect(week).toBeDisabled();
      await check.focus();
      await page.keyboard.press("Enter");
      await expect(feedback).toContainText(response);
      await expect(feedback).toBeInViewport({ ratio: 1 });
      await expect(check).toBeFocused();
      await expect(check).toBeInViewport({ ratio: 1 });
      await expect(week).toBeEnabled({ enabled: correct });
    }
    await week.click();
    await expect(
      page.getByRole("heading", { name: "An example weekly pattern" }),
    ).toBeFocused();
  });
}

test("Quiz choices fit a short phone with doubled text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./#demo");
  await page.getByRole("button", { name: "Start the free lesson" }).click();
  await page.getByRole("button", { name: "Try the sample question" }).click();
  await page.evaluate(async () => {
    await document.fonts.ready;
    const sizes = [
      ...document.querySelectorAll<HTMLElement>("body, body *"),
    ].map((el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const);
    for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page
    .getByRole("radio", { name: "A player’s planned movement" })
    .check();
  await page.getByRole("button", { name: "Check example answer" }).click();
  await expect(page.locator(".learning-example [role=status]")).toBeInViewport({
    ratio: 1,
  });
});

test("The key covers offense, defense and specialists without adding a required step", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./#demo");
  await page.getByRole("button", { name: "Start the free lesson" }).click();
  const examples = page.locator(".position-examples");
  await expect(examples.locator("summary")).toHaveText("See 12 position examples");
  await examples.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(examples.locator("dt")).toHaveText([
    "Quarterback",
    "Running back",
    "Wide receiver",
    "Tight end",
    "Offensive line",
    "Defensive line",
    "Linebacker",
    "Safety",
    "Cornerback",
    "Kicker",
    "Punter",
    "Long snapper",
  ]);
  for (const row of await examples.locator("dd").all())
    await expect(row).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  for (const name of ["Punter", "Cornerback"]) {
    const control = examples.locator("dt button").filter({ hasText: name });
    await expect(control).toHaveAccessibleName(new RegExp(name, "i"));
    await control.click();
    const diagram = examples.getByRole("img", { name: name + " example path from P" });
    await expect(diagram).toBeVisible();
    // Leave room outside the player circle for the arrowhead and a visible shaft.
    const clearance = await diagram.evaluate(svg => {
      const route = svg.querySelector<SVGPathElement>('path[stroke="#ffcf66"]:not([transform])')!;
      return route.getTotalLength() - Number(svg.querySelector("circle")!.getAttribute("r"));
    });
    expect(clearance).toBeGreaterThanOrEqual(15);
  }
  await examples.getByRole("button", { name: "Try the question now" }).click();
  await expect(
    page.getByRole("heading", { name: "Sample question" }),
  ).toBeFocused();
});

test("Offscreen field waits until the visitor approaches About", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const loads: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/repformed-horizontal-football-field.webp"))
      loads.push(r.url());
  });
  await page.goto("./");
  const field = page.locator("#about-repformed img");
  await expect(field).toBeAttached();
  expect((await field.boundingBox())!.y).toBeGreaterThan(1500);
  expect(loads).toHaveLength(0);
  await field.scrollIntoViewIfNeeded();
  await expect
    .poll(() => field.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBe(1672);
  expect(loads).toHaveLength(1);
});
