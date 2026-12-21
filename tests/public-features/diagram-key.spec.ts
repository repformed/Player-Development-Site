import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";
test("The same play arrow stays visible in the lesson and quiz", async ({page, context}) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("./#demo");
  const panel = page.locator(".learning-example");
  for (const name of ["Start the free lesson", "Try the sample question"]) {
    await panel.getByRole("button", { name }).press("Enter");
    const arrow = panel.getByRole("img", { name: /circle marked P/ });
    await expect(arrow).toBeInViewport({ ratio: 1 });
    await expect(arrow.locator("text")).toHaveText("P");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});

test("All 11 position buttons show a distinct path by keyboard", async ({page, context}) => {
  await disableBackend(context);
  await page.setViewportSize({width:320,height:568});
  await page.goto("./#demo");
  await page.getByRole("button",{name:"Start the free lesson"}).click();
  await page.locator(".position-examples summary").press("Enter");
  const rows=page.locator(".position-examples dt button");
  await expect(rows).toHaveCount(11);
  const paths=new Set<string>();
  for(const row of await rows.all()){
    await row.press("Enter");
    await expect(row).toHaveAttribute("aria-expanded","true");
    const path=page.locator(".position-path");
    await expect(path).toHaveCount(1);
    await expect(path).toBeInViewport({ratio:1});
    await expect(row).toBeInViewport({ratio:1});
    if ((await row.textContent())?.startsWith("Running back")) {
      await expect(path.locator("text")).toHaveText(["C","G","P"]);
    }
    await expect(path).toHaveAccessibleName((await row.textContent())+" example path from P");
    paths.add((await path.locator("path").nth(1).getAttribute("d"))!);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  }
  expect(paths.size).toBe(11);
});
