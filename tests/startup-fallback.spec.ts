import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { disableBackend } from "./backendFixture";

test("blocked main entry retains useful contact and retry without claiming submission", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  let blockEntry = true;
  // Vite dev and production entries: fail only the main application module.
  await context.route(
    /\/(?:src\/main\.tsx|assets\/index-[^/]+\.js)(?:\?.*)?$/,
    (route) => (blockEntry ? route.abort() : route.continue()),
  );
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Football Training for Every Position",
  );
  await expect(
    page.getByRole("link", { name: "reload the website" }),
  ).toHaveAttribute("href", "./");
  await expect(
    page.getByRole("link", { name: "email Repformed@gmail.com" }),
  ).toHaveAttribute("href", "mailto:Repformed@gmail.com");
  await expect(page.getByRole("main")).toContainText(
    "does not send a message or submit interest",
  );
  expect(
    (await new AxeBuilder({ page }).include(".startup-fallback").analyze())
      .violations,
  ).toEqual([]);
  blockEntry = false;
  await page.getByRole("link", { name: "reload the website" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    /Football training\s*for every position\./i,
  );
  await expect(page.locator(".startup-fallback")).toHaveCount(0);
});

test("JavaScript-disabled visitors receive an honest contact alternative", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await expect(page.getByRole("main")).toContainText("JavaScript is needed");
  await expect(
    page.getByRole("link", { name: "email Repformed@gmail.com" }),
  ).toBeVisible();
  await context.close();
});

test("successful startup replaces fallback with the actual page", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.goto("./#home");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    /Football training\s*for every position\./i,
  );
  await expect(
    page.getByRole("main", { name: "Repformed website information" }),
  ).toHaveCount(0);
});

test("Without scripts a family can compare every rate and open the free guide", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 600 },
  });
  try {
    const page = await context.newPage();
    await page.goto(baseURL!);
    await expect(page.locator(".startup-plans dt")).toHaveCount(4);
    await expect(page.locator("#membership")).toContainText(
      "before applicable sales tax",
    );
    for (const [name, monthly, annual] of [
      ["Foundation", "9.99", "99"],
      ["Fundamentals", "19.99", "199"],
      ["Position Development", "39.99", "399"],
      ["Elite Coaching", "69.99", "699"],
    ]) {
      const rate = "$" + monthly + " / month or $" + annual + " / year";
      await expect(
        page.locator(".startup-plans div").filter({ hasText: name }),
      ).toContainText(rate);
    }
    await expect(page.locator("form,input")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    const guides = page.getByRole("link", { name: "Browse free guides" });
    await expect(guides).toHaveAttribute("href", "/learn/");
    expect(
      await guides.evaluate((link) => {
        const range = document.createRange();
        range.selectNodeContents(link);
        return range.getClientRects().length;
      }),
    ).toBe(1);
    await page.getByRole("link", { name: "Try the free lesson" }).click();
    await expect(page).toHaveURL(/football-iq\/#diagram$/);
    await expect(page.locator("#diagram")).toBeInViewport();
  } finally {
    await context.close();
  }
});
