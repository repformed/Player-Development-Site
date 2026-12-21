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
  for (const fromLink of [false, true]) {
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(links).toBeVisible();
    if (fromLink) {
      await page.keyboard.press("Tab");
      await expect(links.getByRole("link").first()).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(links).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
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
test("The two social link groups on Contact have distinct names", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.goto("./#contact");
  const groups = page.getByRole("navigation", {
    name: /Official social accounts/,
  });
  await expect(groups).toHaveCount(2);
  const names = await groups.evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute("aria-label")),
  );
  expect(new Set(names).size).toBe(2);
});
