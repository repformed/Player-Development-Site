import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Short laptops show all monthly and annual prices before scrolling", async ({page,context})=>{
  await disableBackend(context);
  await page.setViewportSize({width:1280,height:720});
  await page.goto("./#membership");
  const rates = page.locator(".plan-shortcuts .plan-rates");
  await expect(rates).toHaveCount(4);
  await page.evaluate(()=>document.fonts.ready);
  for(const rate of await rates.all()) await expect(rate).toBeInViewport({ratio:1});
  await expect(page.locator(".membership-availability")).toBeInViewport({ratio:1});
  await page.locator(".plan-shortcuts button").last().press("Enter");
  const elite = page.locator(".proposed-package h2").last();
  await expect(elite).toBeFocused();
  await expect(elite).toBeInViewport({ratio:1});
  expect((await elite.boundingBox())!.y).toBeGreaterThan(75);
});

test("All four guides share the library navigation and keep a separate topic list", async ({page,context})=>{
  await disableBackend(context);
  await page.setViewportSize({width:320,height:740});
  for(const slug of ["learn","football-iq","parent-guide","online-football-training","offensive-line-fundamentals"]){
    await page.goto("./"+slug+"/");
    const top=page.getByRole("navigation",{name:"Main navigation"});
    await expect(top.getByRole("link")).toHaveText(["The platform","Free Guides","Proposed packages"]);
    expect(await top.locator("a").evaluateAll(links=>links.map(a=>a.getAttribute("href")))).toEqual(["/","/learn/","/#membership"]);
    if(slug!=="learn") await expect(page.locator(".top [aria-current=page]")).toHaveAttribute("href","/"+slug+"/");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});

test("Small phones can compare rates immediately without losing the availability notice", async ({page,context})=>{
  await disableBackend(context);
  for(const [width,height,visible] of [[320,568,1],[390,664,4]]){
    await page.setViewportSize({width,height});
    await page.goto("./#membership");
    const rates = page.locator(".plan-shortcuts .plan-rates");
    await expect(rates).toHaveCount(4);
    await page.evaluate(()=>document.fonts.ready);
    await expect(page.locator(".membership-availability")).toBeInViewport({ratio:1});
    await expect(rates.nth(visible-1)).toBeInViewport({ratio:1});
  }
});
