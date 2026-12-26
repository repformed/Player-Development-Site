import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test.use({ serviceWorkers: "block" });

test("Home waits to fetch each public screen until it is opened", async ({ page, context }) => {
  await disableBackend(context);
  const loaded = new Set<string>();
  page.on("request", req => {
    const chunk = new URL(req.url()).pathname.match(/\/assets\/(FamilyDemo|Membership|CustomerHelp|MeetTheStaff|Contact)-[\w-]+\.js$/);
    if (chunk) loaded.add(chunk[1]);
  });
  await page.goto("./");
  await expect(page.locator(".hero .training-poster")).toBeVisible();
  expect([...loaded]).toEqual([]);
  const expected: string[] = [];
  for (const [hash, name] of [
    ["membership", "Membership"],
    ["staff", "MeetTheStaff"],
    ["contact", "Contact"],
    ["customer-help", "CustomerHelp"],
    ["demo", "FamilyDemo"],
  ]) {
    await page.goto("./#" + hash);
    expected.push(name);
    await expect.poll(() => [...loaded]).toEqual(expected);
    await expect(page.locator("#main-content h1").first()).toBeVisible();
    await page.goto("./#home");
    await expect(page.locator(".hero .training-poster")).toBeVisible();
  }
});

test("A failed package download offers recovery and the home link still works", async ({ page, context }) => {
  await disableBackend(context);
  await page.route(/\/assets\/Membership-[\w-]+\.js$/, route => route.abort());
  await page.goto("./");
  await page.locator(".hero a[href='#membership']").click();
  await expect(page.getByRole("button", { name: "Reload screen" })).toBeVisible();
  await page.goto("./#home");
  await expect(page.locator(".hero .training-poster")).toBeVisible();
});
