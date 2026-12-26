import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Every fictional athlete gets the same equipment-free diagram practice", async ({ page, context }) => {
  await disableBackend(context);
  await page.goto("./#demo");
  const picker = page.getByRole("group", { name: "Fictional athletes" });
  for (const name of ["Avery", "Casey", "Jordan", "Morgan"]) {
    if (name === "Jordan") await page.getByRole("button", { name: "Add fictional athlete Jordan" }).click();
    if (name === "Morgan") await page.getByRole("button", { name: "Solo athlete", exact: true }).click();
    await picker.getByRole("button", { name: new RegExp("^" + name) }).click();
    await expect(page.getByRole("heading", { name: "Next illustrative session · " + name })).toBeVisible();
    await expect(picker).not.toContainText(/Age |Defensive back/i);
    await expect(page.locator(".demo-drill-list li")).toHaveText([
      "Trace the route · No equipment needed",
      "Spot the opening · No equipment needed",
    ]);
    await expect(page.locator(".session-fit")).toContainText("Every sample athlete");
  }
  await expect(picker).toContainText("Safety");
});
