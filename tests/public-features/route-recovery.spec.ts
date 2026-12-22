import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("A failed package screen download offers a working reload on the same route", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  const screen =
    /\/(?:assets\/Membership-[^/]+\.js|src\/Membership\.tsx)(?:\?.*)?$/;
  await page.route(screen, (route) => route.abort("failed"));
  await page.goto("./#membership");
  const reload = page.getByRole("button", { name: "Reload page" });
  await expect(reload).toBeVisible();
  await page.unroute(screen);
  await reload.click();
  await expect(page.locator(".plan-shortcuts .plan-rates")).toHaveCount(4);
  await expect(page).toHaveURL(/#membership$/);
});
