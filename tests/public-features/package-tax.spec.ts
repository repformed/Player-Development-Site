import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("All eight package rates explain tax and keep enrollment closed", async ({context, page}) => {
  await disableBackend(context);
  await page.goto("./#membership");
  const notice = page.getByRole("region", {name: "Current availability"});
  await expect(notice).toContainText("monthly and annual prices exclude applicable sales tax");
  await expect(page.locator(".plan-terms")).toContainText("12 monthly payments before tax");
  await expect(page.locator(".plan-terms")).toContainText("does not enroll you or take payment");
  for (const width of [320, 375, 760, 1440]) {
    await page.setViewportSize({width, height: 812});
    const nav = page.getByRole("navigation", {name: "Jump to a proposed package"});
    for (const [name, monthly, annual] of [
      ["Foundation","9.99","99"],
      ["Fundamentals","19.99","199"],
      ["Position Development","39.99","399"],
      ["Elite Coaching","69.99","699"],
    ]) {
      if (width <= 760) {
        const link = nav.getByRole("button", {name:new RegExp(name)});
        await expect(link).toContainText("$"+monthly+" / month");
        await expect(link).toContainText("$"+annual+" / year");
      }
      const card = page.getByRole("article", {name,exact:true});
      await expect(card.locator(".proposal-price strong")).toHaveText("$"+monthly);
      await expect(card.locator(".proposal-annual")).toContainText("$"+annual+" / year");
      await expect(card.getByText(/Plus applicable sales tax/)).toBeVisible();
      await expect(card.getByText("Not available to purchase")).toBeVisible();
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
  }
});

test("The homepage lesson link opens the actual lesson directly", async ({context,page})=>{
  await disableBackend(context);
  await page.goto("./");
  await page.getByRole("link",{name:"free Football IQ lesson and quiz",exact:true}).press("Enter");
  await expect(page).toHaveURL(/#demo-lesson$/);
  await expect(page.locator(".learning-example-panel h3")).toBeFocused();
});
