import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("Phone lays out each home section as it approaches and retains it on return", async ({ context, page }) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("./#home");
  const sections = page.locator("main.home > .reveal");
  await expect(sections).toHaveCount(5);
  const finish = sections.last();
  await expect(finish).toHaveCSS("content-visibility", "auto");
  for (const section of await sections.all()) {
    await section.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(section).toHaveAttribute("data-visible", "true");
    await expect(section).toHaveCSS("content-visibility", "visible");
    await expect(section).toBeInViewport();
  }
  const back = page.getByRole("button", { name: "Back to top", exact: true });
  await back.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("main.home h1")).toBeFocused();
  await expect(page.locator("main.home h1")).toBeInViewport();
  await expect(finish).toHaveCSS("content-visibility", "visible");
});

test("Phone visitors using reduced motion get the complete layout immediately", async ({ context, page }) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./#home");
  const finish = page.locator("main.home > .reveal").last();
  await expect(finish).toHaveCSS("content-visibility", "visible");
  await expect(finish).toHaveCSS("opacity", "1");
  await expect(finish.getByRole("link", { name: "Explore packages" })).toBeVisible();
});

test("Keyboard focus can enter the final phone section before manual scrolling", async ({ context, page }) => {
  await disableBackend(context);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("./#home");
  const finish = page.locator("main.home > .reveal").last();
  await expect(finish).toHaveCSS("content-visibility", "auto");
  const interest = finish.getByRole("link", { name: "Express interest" });
  await interest.focus();
  await expect(interest).toBeFocused();
  await expect(interest).toBeInViewport();
  await expect(finish).toHaveCSS("content-visibility", "visible");
  await page.keyboard.press("Tab");
  const packages = finish.getByRole("link", { name: "Explore packages" });
  await expect(packages).toBeFocused();
  await expect(packages).toBeInViewport();
});

test("The phone homepage stays stationary through startup and return from the demo", async ({ context, page }) => {
  await disableBackend(context);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const home = page.locator("#main-content:has(> main.home)");
  await expect(home).toHaveCSS("animation-name", "none");
  await expect(home).toHaveCSS("transform", "none");
  await page.locator(".hero a[href='#demo']").click();
  await expect(page.locator("#main-content h1").first()).toBeVisible();
  await page.setViewportSize({ width: 700, height: 900 });
  await page.goto("./#home");
  await expect(home).toHaveCSS("animation-name", "none");
  await expect(home).toHaveCSS("transform", "none");
  await expect(page.locator(".hero a[href='#demo']")).toBeInViewport();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(home).toHaveCSS("animation-name", "page-arrive");
});
