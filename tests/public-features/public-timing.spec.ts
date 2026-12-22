import { expect, test } from "@playwright/test";

test("Public proposals and example week agree on the planned opening", async ({
  page,
  context,
  baseURL,
}) => {
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(baseURL!).origin &&
    r.request().method() === "GET"
      ? r.continue()
      : r.abort(),
  );
  await page.goto("/#membership");
  const delivery = page.getByRole("region", {
    name: "Proposed delivery rhythm",
  });
  await expect(delivery).toContainText("Mondays at 12:00 a.m. Central Time.");
  await expect(delivery).toContainText("80%");
  await expect(delivery).not.toContainText(/on Sundays/i);
  await page
    .getByRole("link", { name: "free lesson and quiz", exact: true })
    .click();
  const title = page.getByRole("heading", { name: /Example lesson: read/ });
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
  await page.getByRole("button", { name: "Try the sample question" }).click();
  await page
    .getByRole("radio", { name: "A player’s planned movement" })
    .check();
  await page.getByRole("button", { name: "Check example answer" }).click();
  await page.getByRole("button", { name: "See the example week" }).click();
  await expect(page.locator(".learning-example")).toContainText(
    "Mondays at 12:00 a.m. Central Time.",
  );
  await expect(page.locator(".learning-example")).toContainText("80%");
});

for (const route of ["/", "/service-policies/"])
  test("Static public card " + route, async ({ request, baseURL }) => {
    const res = await request.get(baseURL! + route);
    expect(res.status()).toBe(200);
    const html = await res.text();
    for (const key of ["og:image", "twitter:image"]) {
      expect(html).toContain(
        key +
          '" content="https://repformed.com/assets/repformed-social-profile.png"',
      );
    }
    expect(html).toContain('name="twitter:card" content="summary"');
    expect(html).toContain(
      'rel="canonical" href="https://repformed.com' + route + '"',
    );
  });
