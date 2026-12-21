import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Guided demo and lesson history restore the matching page and keyboard focus", async ({
  page,
  context,
}) => {
  await disableBackend(context);
  await page.goto("./#demo-lesson");
  const lesson = page.getByRole("heading", { name: /Example lesson:/ });
  const intro = page.getByRole("heading", {
    name: "Explore fictional practice.",
  });
  const open = page.getByRole("button", { name: "Open learning example" });
  await expect(lesson).toBeFocused();
  await page.getByRole("button", { name: "Try the sample question" }).click();
  await expect(
    page.getByRole("heading", { name: "Sample question" }),
  ).toBeFocused();
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  await page
    .getByRole("link", { name: "Guided demo", exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/#demo$/);
  await expect(open).toBeVisible();
  await expect(intro).toBeFocused();
  await page.goBack();
  await expect(lesson).toBeFocused();
  await expect(lesson).toBeInViewport();
  await page.goForward();
  await expect(intro).toBeFocused();
  await expect(open).toBeVisible();
});
