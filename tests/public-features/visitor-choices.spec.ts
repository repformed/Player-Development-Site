import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page, context }) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
});

for (const network of [
  { saveData: true },
  { effectiveType: "2g" },
  { effectiveType: "3g" },
]) {
  test(
    "A constrained connection waits for play " + JSON.stringify(network),
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.addInitScript(
        (value) => Object.defineProperty(navigator, "connection", { value }),
        network,
      );
      const requests: string[] = [];
      page.on("request", (r) => {
        if (r.url().includes("training-loop.")) requests.push(r.url());
      });
      await page.goto("./");
      const poster = page.locator(".hero .training-poster");
      await expect
        .poll(() => poster.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
      await expect(page.locator(".hero video")).toHaveCount(0);
      expect(requests).toEqual([]);
      await page
        .getByRole("button", { name: "Play background video", exact: true })
        .press("Enter");
      await expect(page.locator(".hero video")).toHaveClass(/is-playing/);
      expect(requests.length).toBeGreaterThan(0);
      await page
        .getByRole("button", { name: "Pause background video" })
        .click();
      await expect(page.locator(".hero video")).toHaveJSProperty(
        "paused",
        true,
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(page.locator(".hero video")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /background video/ }),
      ).toHaveCount(0);
    },
  );
}
test("Compare all four monthly prices without submitting interest", async ({
  page,
}) => {
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST") writes.push(r.url());
  });
  await page.goto("./#membership");
  const nav = page.getByRole("navigation", {
    name: "Jump to a proposed package",
  });
  await expect(nav).toBeVisible();
  await expect(nav.locator("strong")).toHaveText([
    "$9.99",
    "$19.99",
    "$39.99",
    "$69.99",
  ]);
  for (const name of [
    "Foundation",
    "Fundamentals",
    "Position Development",
    "Elite Coaching",
  ]) {
    await nav.getByRole("button", { name: new RegExp(name) }).press("Enter");
    const title = page.getByRole("heading", { name, exact: true });
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport({ ratio: 1 });
    expect((await title.boundingBox())!.y).toBeGreaterThan(75);
  }
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});
test("Retaking a sample quiz explains the weekly rule and keeps the higher score", async ({
  page,
}) => {
  await page.goto("./#demo");
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await btn("Start the free lesson").click();
  await btn("Try the sample question").click();
  await page
    .getByRole("radio", { name: "A player’s planned movement" })
    .check();
  await btn("Check example answer").click();
  await expect(btn("See the example week")).toBeInViewport({ ratio: 1 });
  await btn("See the example week").click();
  const week = page.getByRole("region", { name: "Sample quiz scores" });
  const status = week.getByRole("status");
  await expect(status).toContainText("locked");
  await btn("Try an 80% retake").press("Enter");
  await expect(status).toContainText("midnight Central");
  await btn("Try a lower retake").press("Enter");
  await expect(status).toContainText("stays at 80%");
  await expect(week.locator("dd")).toHaveText(["100%", "80%"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await btn("Reset sample scores").click();
  await expect(week.locator("dd")).toHaveText(["100%", "60%"]);
  const audit = await new AxeBuilder({ page })
    .include(".sample-week")
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
});

test("Each package name wraps between whole words on a phone", async ({
  page,
}) => {
  await page.goto("./#membership");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 375, 390, 414, 430, 500, 501, 540, 760]) {
    await page.setViewportSize({ width, height: 820 });
    const broken = await page
      .locator(".proposed-package h2")
      .evaluateAll((titles) =>
        titles.flatMap((title) => {
          const node = title.firstChild!;
          const range = document.createRange();
          return Array.from(title.textContent!.matchAll(/\S+/g))
            .filter((m) => {
              range.setStart(node, m.index!);
              range.setEnd(node, m.index! + m[0].length);
              return range.getClientRects().length > 1;
            })
            .map((m) => m[0]);
        }),
      );
    expect(broken, "Broken package name at " + width + "px").toEqual([]);
  }
});

for (const width of [320, 390]) {
  test(
    "Tab back through every position below the header at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("./#demo");
      await page.getByRole("button", { name: "Start the free lesson" }).click();
      await page.locator(".position-examples summary").press("Enter");
      const rows = page.locator(".position-examples dt button");
      const close = page.getByRole("button", {
        name: "Close learning example",
      });
      for (
        let i = 0;
        i < 16 && !(await close.evaluate((b) => document.activeElement === b));
        i++
      )
        await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      let checked = 0;
      for (let i = 0; i < 16 && checked < 11; i++) {
        await page.keyboard.press("Shift+Tab");
        const active = rows.and(page.locator(":focus"));
        if (!(await active.count())) continue;
        await expect
          .poll(() =>
            active.evaluate((el) => {
              const b = el.getBoundingClientRect();
              return (
                el.contains(document.elementFromPoint(b.x + 8, b.top + 3)) &&
                el.contains(document.elementFromPoint(b.x + 8, b.bottom - 3))
              );
            }),
          )
          .toBe(true);
        checked++;
      }
      expect(checked).toBe(11);
    },
  );
}

for (const width of [320, 390]) {
  test(
    "Shift Tab keeps the selected radio and label in view at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("./#demo");
      await page.getByRole("button", { name: "Start the free lesson" }).click();
      await page
        .getByRole("button", { name: "Try the sample question" })
        .click();
      const first = page.getByRole("radio", {
        name: "A player’s planned movement",
      });
      await first.check();
      const check = page.getByRole("button", { name: "Check example answer" });
      await check.press("Enter");
      await expect(
        page.getByRole("button", { name: "See the example week" }),
      ).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Shift+Tab");
      await expect(first).toBeFocused();
      await expect
        .poll(() =>
          first.evaluate((el) => {
            const label = el.closest("label")!;
            const b = label.getBoundingClientRect();
            return (
              label.contains(document.elementFromPoint(b.x + 8, b.top + 2)) &&
              label.contains(document.elementFromPoint(b.x + 8, b.bottom - 2))
            );
          }),
        )
        .toBe(true);
    },
  );
}

test("A package link opens the lesson directly and practice choices stay legible", async ({ page }) => {
  await page.goto("./#membership");
  await page.getByRole("link", { name: "free lesson and quiz", exact: true }).press("Enter");
  const heading = page.locator(".learning-example-panel h3");
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await page.goBack();
  await expect(page.locator(".membership-availability")).toBeVisible();
  await page.goForward();
  await expect(heading).toBeFocused();
  await page.reload();
  await expect(heading).toBeFocused();
  const controls = page.locator("#demo-setup-label, .family-view-tabs button");
  await expect(controls).toHaveCount(3);
  for (const width of [320, 375, 390, 414, 768]) {
    await page.setViewportSize({ width, height: 640 });
    for (const control of await controls.all()) {
      expect(await control.evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize) >= 15 &&
        el.scrollWidth <= el.clientWidth + 1 &&
        el.getBoundingClientRect().right <= window.innerWidth &&
        (el.tagName !== "BUTTON" || el.getBoundingClientRect().height >= 44),
      )).toBe(true);
    }
  }
});

test("The lesson shortcut follows the same app boundary as the demo", async ({ page }) => {
  await page.goto("./?source=app#demo-lesson");
  await expect(page).toHaveURL(/#app$/);
  await expect(page.getByRole("heading", { name: "Your training starts here." })).toBeVisible();
  await expect(page.locator(".learning-example")).toHaveCount(0);
});
