import { expect, test } from "@playwright/test";

for (const action of ["online", "button"]) {
  test(`account setup recovers by ${action} without reloading`, async ({ page }) => {
    let available = false;
    let requests = 0;
    await page.route("**/content-config.json", route => {
      if (!available) return route.abort("internetdisconnected");
      requests++;
      return route.fulfill({
        json: {
          enabled: true,
          url: "https://abcdefghijklmnopqrst.supabase.co",
          publishableKey: "sb_publishable_1234567890abcdefghijklmnopqrstuvwxyz",
          membersEnabled: true,
          membersSignupEnabled: false,
        },
      });
    });
    await page.route("https://**.supabase.co/**", route => route.abort());
    await page.goto("./#account");
    const button = page.getByRole("button", { name: "Try again", exact: true });
    await expect(button).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    const marker = await page.evaluate(() => performance.timeOrigin);
    available = true;
    if (action === "online") await page.evaluate(() => window.dispatchEvent(new Event("online")));
    else await button.click();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator('input[type="password"]')).toBeVisible();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(marker);
    expect(requests).toBe(1);
  });
}
