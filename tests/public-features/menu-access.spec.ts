import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Escape closes the phone menu and restores the opening button", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  const links = page.getByRole("navigation", { name: "Mobile navigation" });
  for (const from of ["toggle", "first", "last"]) {
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(links).toBeVisible();
    if (from === "first") {
      await page.keyboard.press("Tab");
      await expect(links.getByRole("link").first()).toBeFocused();
    } else if (from === "last") {
      await links.getByRole("link").last().focus();
    }
    await page.keyboard.press("Escape");
    await expect(links).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toBeInViewport({ ratio: 1 });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  }
});

test("Tab past the menu leaves the Contact topic visible and focused", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./#contact");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  const menu = page.getByRole("navigation", { name: "Mobile navigation" });
  const topic = page.getByRole("combobox", {
    name: "What is your question about?",
  });
  await expect(topic).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const doubled of [false, true]) {
    if (doubled) {
      await page.evaluate(() => {
        const sizes = [
          ...document.querySelectorAll<HTMLElement>("body, body *"),
        ].map((el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const);
        for (const [el, size] of sizes) el.style.fontSize = `${size * 2}px`;
      });
    }
    await trigger.focus();
    await page.keyboard.press("Enter");
    await menu.getByRole("link").last().focus();
    await page.keyboard.press("Tab");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(topic).toBeFocused();
    await expect
      .poll(() =>
        topic.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const header = document
            .querySelector("header")!
            .getBoundingClientRect();
          return (
            rect.top >= header.bottom &&
            rect.bottom <= innerHeight &&
            document.elementFromPoint(
              rect.left + rect.width / 2,
              rect.top + rect.height / 2,
            ) === el
          );
        }),
      )
      .toBe(true);
  }
});

test("Widening the menu transfers keyboard focus to the desktop navigation", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./#contact");
  const trigger = page.getByRole("button", { name: "Open navigation" });
  const menu = page.getByRole("navigation", { name: "Mobile navigation" });
  const desktop = page.getByRole("navigation", { name: "Main navigation" });
  for (const fromLink of [true, false]) {
    // Check each transition before sending a keyboard event after resize.
    await expect(trigger).toBeVisible();
    await trigger.focus();
    await expect(trigger).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    if (fromLink)
      await menu.getByRole("link", { name: "Meet the staff" }).focus();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(menu).toHaveCount(0);
    const destination = desktop.getByRole("link", {
      name: fromLink ? "Meet the staff" : "Contact",
    });
    await expect(destination).toBeFocused();
    await expect(destination).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveCount(0);
  }
});

test("A visitor can reconstruct the address even when the email link is unavailable", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(baseURL!);
    await expect(page.getByRole("main")).toContainText(
      "type Repformed, then the @ sign, then gmail.com",
    );
  } finally {
    await context.close();
  }
});
test("Contact keeps one social navigation group and restores the footer on return home", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.goto("./#contact");
  const social = { name: "Official social accounts", exact: true };
  const footer = page.locator("footer");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("navigation", social).getByRole("link"),
  ).toHaveCount(5);
  await expect(footer.locator(".footer-follow")).toHaveCount(0);
  await expect(page.getByRole("navigation", social)).toHaveCount(1);
  await footer.getByRole("link", { name: "Home", exact: true }).click();
  await expect(
    footer.getByRole("navigation", social).getByRole("link"),
  ).toHaveCount(5);
  await expect(page.getByRole("navigation", social)).toHaveCount(1);
});

test.describe("Pointer navigation with the menu open", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 820, height: 1180 },
    reducedMotion: "reduce",
  });
  for (const method of ["tap", "click"] as const) {
    test(
      "The free demo opens on the first " + method,
      async ({ page, context }) => {
        await disableBackend(context);
        await page.goto("./");
        await page.getByRole("button", { name: "Open navigation" })[method]();
        const menu = page.getByRole("navigation", {
          name: "Mobile navigation",
        });
        await expect(menu).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const demo = page
          .getByRole("link", { name: "Try the free demo", exact: true })
          .first();
        await demo[method]();
        await expect(page).toHaveURL(/#demo$/);
        await expect(menu).toHaveCount(0);
        await expect(page).toHaveTitle("Free football demo | Repformed");
      },
    );
  }
});
test("A direct public route and browser history restore the right title", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.goto("./#contact");
  await expect(page).toHaveTitle("Contact | Repformed");
  await page
    .locator("footer")
    .getByRole("link", { name: "Home", exact: true })
    .click();
  await expect(page).toHaveTitle(
    "Football Training for 12 Positions | Repformed",
  );
  await page.goBack();
  await expect(page).toHaveTitle("Contact | Repformed");
});
