import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("The sample week leads to the free downs lesson without an account", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.goto("./#demo-lesson");
  await page.getByRole("button", { name: "Try the sample question" }).click();
  await page
    .getByRole("radio", { name: "A player’s planned movement" })
    .check();
  await page.getByRole("button", { name: "Check example answer" }).click();
  await page.getByRole("button", { name: "See the example week" }).click();
  const link = page.getByRole("link", {
    name: "Practice downs and distance in the free guide",
  });
  await expect(link).toBeVisible();
  await link.press("Enter");
  await expect(page).toHaveURL(/football-iq\/#downs$/);
  await expect(page.locator("#downs")).toBeInViewport();
  await expect(page.locator("#downs")).toContainText("down");
});
