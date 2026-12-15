import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test("signed-out visitors can try Football IQ without saving or leaving the site", async ({
  context,
  page,
}, info) => {
  await disableBackend(context);
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (info.project.name === "phone") {
    await page.setViewportSize({ width: 320, height: 844 });
  }
  await page.goto("./#home");
  const origin = new URL(page.url()).origin;
  const writes: string[] = [];
  const externalDemoReads: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method())) {
      writes.push(request.method());
    }
    if (
      page.url().includes("/features/football-iq-demo.html") &&
      new URL(request.url()).origin !== origin
    ) {
      externalDemoReads.push(request.url());
    }
  });

  const hero = page.locator(".hero");
  await hero.getByRole("button", { name: "See how it works" }).click();
  await expect(page.locator("#how-it-works")).toBeFocused();
  await expect(page).toHaveURL(/#home$/);
  await hero.getByRole("link", {
    name: "Try the interactive Football IQ demo",
  }).click();
  await expect(page.getByRole("heading", { name: "Read the field.", exact: true })).toBeVisible();
  expect(new URL(page.url()).origin).toBe(origin);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const savedBefore = await page.evaluate(() => [localStorage.length, sessionStorage.length]);

  const choose = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const feedback = page.getByRole("status");
  const field = page.locator("#quiz-field");
  const ball = field.locator("#quiz-ball");
  const trail = field.locator("#gain-trail");
  await expect(ball).toHaveAttribute("visibility", "hidden");
  await choose("Gold’s own 40");
  await expect(feedback).toContainText("Not quite.");
  await expect(page.getByRole("button", { name: "Next read" })).toBeHidden();

  await choose("The 50-yard line");
  await expect(feedback).toContainText("Correct.");
  await choose("Next read");
  await expect(ball).toHaveAttribute("cx", "72");
  await choose("Gold’s own 40");
  await choose("Next read");
  await choose("The 50-yard line");
  await expect(feedback).toContainText("Not quite.");
  await expect(trail).toHaveAttribute("visibility", "hidden");
  await expect(ball).toHaveAttribute("cx", "72");
  await choose("The opponent’s 40");
  await expect(ball).toHaveAttribute("cx", "308");
  await expect(trail).toHaveAttribute("visibility", "visible");
  await expect(field.locator("#quiz-field-desc")).toContainText("20-yard gain");
  await choose("Finish lesson");
  await expect(page.getByRole("heading", { name: "You found midfield and both 40s." })).toBeFocused();
  await expect(field).toBeHidden();
  await choose("Try the demo again");
  await expect(page.getByRole("heading", { name: "Which line divides the field into two halves?" })).toBeFocused();
  await expect(trail).toHaveAttribute("visibility", "hidden");
  await expect(ball).toHaveAttribute("visibility", "hidden");
  await expect(page.getByText("Morgan · Week 1 example")).toBeVisible();
  await expect(page.getByRole("heading", { name: "One cue. One drill." })).toBeVisible();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual(savedBefore);
  expect(externalDemoReads).toEqual([]);

  await page.getByRole("link", { name: "Try the next free lesson: Downs & Distance" }).click();
  await expect(page).toHaveURL(/\/football-iq\/#downs$/);
  expect(new URL(page.url()).origin).toBe(origin);
  await expect(page.locator("#downs")).toBeVisible();
  await page.goBack();
  await page.getByRole("link", { name: "Back to planned packages" }).click();
  await expect(page).toHaveURL(/#membership$/);
  expect(new URL(page.url()).origin).toBe(origin);
  await expect(page.getByRole("heading", { name: "Choose the support your athlete needs." })).toBeVisible();
  expect(writes).toEqual([]);
});
