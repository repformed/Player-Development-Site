import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test.beforeEach(async ({context}) => disableBackend(context));

test("Landscape visitors can reach the last menu item and return to the trigger", async ({page})=>{
  for (const [width, height] of [[667,375],[844,390]]) {
    await page.setViewportSize({width,height});
    await page.goto("./");
    const open = page.getByRole("button",{name:"Open navigation"});
    await open.click();
    const last = page.getByRole("navigation",{name:"Mobile navigation"}).getByRole("link").last();
    await last.focus();
    await expect(last).toBeInViewport({ratio:1});
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
    await expect(open).toBeInViewport({ratio:1});
  }
});

test("Failed background sources leave a portrait without a dead Pause button", async ({page})=>{
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.route("**/training-loop.*",route=>route.abort("failed"));
  await page.goto("./");
  await expect(page.locator(".training-poster")).toBeVisible();
  await expect(page.locator(".hero-motion-control")).toHaveCount(0);
  await expect(page.locator(".hero a[href='#demo']")).toBeVisible();
});

test("A limited 4G connection keeps the controls usable without fetching the clip or distant family photo",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.addInitScript(()=>Object.defineProperty(navigator,"connection",{value:{effectiveType:"4g",downlink:1.6}}));
  const media:string[]=[];
  page.on("request",r=>{if(/training-loop|family-football/.test(r.url()))media.push(r.url())});
  await page.goto("./");
  await expect(page.getByRole("button",{name:"Play background video"})).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  expect(media).toEqual([]);
  await page.locator(".path-family").scrollIntoViewIfNeeded();
  await expect.poll(()=>page.locator(".path-family img").evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBeGreaterThan(0);
});

test("The demo menu scrolls to its last link in landscape with enlarged text", async ({page})=>{
  await page.setViewportSize({width:667,height:375});
  await page.goto("./#demo");
  const open=page.getByRole("button",{name:"Open navigation"});
  await open.click();
  const menu=page.getByRole("navigation",{name:"Mobile navigation"});
  await expect(menu).toBeVisible();
  await page.evaluate(()=>{
    const sizes=[...document.querySelectorAll<HTMLElement>("header,header *")].map(el=>[el,parseFloat(getComputedStyle(el).fontSize)] as const);
    for(const [el,size] of sizes) el.style.fontSize=size*2+"px";
  });
  const header=page.locator("header");
  await header.evaluate(el=>{el.scrollTop=el.scrollHeight});
  await expect(menu.getByRole("link").last()).toBeInViewport({ratio:1});
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(page.locator(".demo-strip")).toBeVisible();
});
