import { test, expect } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("every free guide includes the line guide and identifies the active page", async ({ page, context }) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 740 });
  const paths = ["online-football-training", "football-iq", "offensive-line-fundamentals", "parent-guide"];
  for (const slug of paths) {
    await page.goto(`./${slug}/`);
    const nav = page.getByRole("navigation", { name: "Learning resources" });
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute("href", `/${slug}/`);
    for (const path of paths) await expect(nav.locator(`a[href="/${path}/"]`)).toHaveCount(1);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const line = nav.getByRole("link", { name: "Offensive line", exact: true });
    await line.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/offensive-line-fundamentals\/$/);
  }
});

test("the home week explains both passing scores and leads to the free lesson", async ({ page, context }) => {
  await disableBackend(context);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#home");
  const week = page.locator("#how-it-works");
  await expect(week).toContainText("midnight Central time");
  await expect(week).toContainText("at least 80% on each quiz");
  await expect(week).toContainText("lower retake never replaces your best score");
  await week.getByRole("link", { name: "Try the lesson and quiz" }).click();
  await expect(page.getByRole("heading", { name: "Example lesson: read the diagram’s key." })).toBeFocused();
  await page.getByRole("button", { name: "Try the sample question" }).click();
  await expect(page.getByRole("radio", { name: "A player’s planned movement" })).toBeVisible();
});

test("Back from comparison shows the free lesson start with cleared answers", async ({ page, context }) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./#home");
  await page.locator(".hero").getByRole("link", { name: "Try the free demo" }).click();
  const start = page.getByRole("button", { name: "Start the free lesson" });
  await start.click();
  await page.getByRole("button", { name: "Try the sample question" }).click();
  await page.getByRole("radio", { name: "A player’s planned movement" }).check();
  await page.getByRole("button", { name: "Check example answer" }).click();
  await page.getByRole("button", { name: "See the example week" }).click();
  await page.getByRole("button", { name: "Try an 80% retake" }).click();
  await page.getByRole("link", { name: "Compare proposed plans" }).click();
  await expect(page.locator(".proposed-package")).toHaveCount(4);
  await page.goBack();
  await expect(page).toHaveURL(/#demo$/);
  await expect(page.getByRole("heading", {name:"Try Football IQ."})).toBeFocused();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("radio", {name:"A player’s planned movement"})).toHaveCount(0);
});

test("Free Guides lists all four destinations without scripting", async ({ browser, baseURL }) => {
  const page = await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:568}});
  try {
    await page.goto(new URL("/learn/",baseURL).href);
    const cards = page.getByRole("list", {name:"Free football resources"}).getByRole("link");
    await expect(cards).toHaveCount(4);
    await expect(cards).toHaveText([/Football IQ lessons/, /Offensive line fundamentals/, /Online training overview/, /Parent guide/]);
    await cards.nth(1).click();
    await expect(page).toHaveURL(/\/offensive-line-fundamentals\/$/);
    await expect(page.locator('nav [aria-current="page"]')).toHaveText("Offensive line");
  } finally {
    await page.close();
  }
});

test("visitors can go straight to Free Guides from the public demo menu", async ({ page, context }) => {
  await disableBackend(context);
  await page.goto("./#demo");
  // The static fallback can paint before React mounts the responsive navigation.
  await expect(page.getByRole("banner")).toBeVisible();
  const menu = page.getByRole("button", { name: "Open navigation" });
  if (await menu.isVisible()) await menu.click();
  const guides = page.getByRole("banner").getByRole("link", { name: "Free Guides", exact: true });
  await expect(guides).toHaveAttribute("href", "/learn/");
  await guides.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Free Football Guides");
  await page.goBack();
  await expect(page.getByRole("button", {name:"Start the free lesson"})).toBeVisible();
  await page.goto("./?source=app#demo");
  await expect(page).toHaveURL(/#app$/);
  await expect(page.getByRole("link",{name:"Free Guides",exact:true})).toHaveCount(0);
});
