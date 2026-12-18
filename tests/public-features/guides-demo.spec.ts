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
test("signed-out visitors can reach the free demo from Guides and answer the sample", async ({ page }) => {
  const privateRequests: string[] = [];
  page.on("request", request => {
    // The existing signed-out shell requests the published catalog. The
    // same-origin guard above blocks that remote read throughout this test.
    const url = new URL(request.url());
    const catalog = url.pathname === "/rest/v1/training_resources" &&
      url.searchParams.get("status") === "eq.published";
    if (request.method() !== "GET" || (!catalog && /^\/(rest|auth|functions|storage)\/v1\//.test(url.pathname)))
      privateRequests.push(request.method() + " " + url.pathname);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Football training\s*for every position\./i);
  await expect(page.locator(".hero").getByRole("link", { name: "Try the free demo" })).toBeInViewport();
  const menu = page.getByRole("button", { name: "Open navigation", exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: "Free Guides", exact: true }).click();
  await expect(page).toHaveURL(/\/learn\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Free Football Guides");
  await page.getByRole("link", { name: "Try the free demo" }).click();
  await expect(page).toHaveURL(/\/#demo$/);
  await page.getByRole("button", { name: "Open learning example" }).click();
  await page.getByRole("button", { name: "Try the sample question" }).click();
  await page.getByRole("radio", { name: "A player’s planned movement" }).check();
  await page.getByRole("button", { name: "Check example answer" }).click();
  await expect(page.getByRole("status").filter({ hasText: "That matches this example" })).toBeVisible();
  expect(privateRequests).toEqual([]);
});
