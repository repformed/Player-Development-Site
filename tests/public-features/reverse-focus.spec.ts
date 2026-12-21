import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Reverse Tab keeps package actions below the fixed header", async ({ context, page }) => {
  await disableBackend(context);
  await page.emulateMedia({reducedMotion:"reduce"});
  for (const width of [320,1366]) {
    await page.setViewportSize({width,height:568});
    await page.goto("./#membership");
    await page.evaluate(()=>document.fonts.ready);
    const button = page.getByRole("button",{name:"Express interest in Foundation"});
    await page.getByRole("button",{name:"Express interest in Fundamentals"}).focus();
    await page.keyboard.press("Shift+Tab");
    await expect(button).toBeFocused();
    await expect.poll(()=>button.evaluate(el=>{
      const box=el.getBoundingClientRect();
      return box.top>=document.querySelector("header")!.getBoundingClientRect().bottom && box.bottom<=innerHeight;
    })).toBe(true);
  }
});

test("Opening all 11 positions leaves one quiz action",async({context,page})=>{
  await disableBackend(context);
  await page.goto("./#demo-lesson");
  const choices = page.getByRole("button",{name:/^Try the (sample question|question now)$/});
  await expect(choices).toHaveCount(1);
  await page.locator(".position-examples summary").click();
  await expect(choices).toHaveCount(1);
  await choices.click();
  await expect(page.getByRole("heading",{name:"Sample question"})).toBeFocused();
});
