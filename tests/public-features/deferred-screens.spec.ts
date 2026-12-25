import { expect, test } from "@playwright/test";
import { disableBackend } from "../backendFixture";

test.use({ serviceWorkers: "block" });

const members = /\/assets\/(MemberAccount|Workspaces|StaffTraining|MobileTraining|MobileStaffHome|VideoReview|WorkoutBuilder|ContentApprovals|ContentStudio)-[\w-]+\.js$/;
test("visiting the homepage does not download member and staff screens", async ({page,context}) => {
  await disableBackend(context);
  const scripts: string[] = [];
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (members.test(path)) scripts.push(path);
  });
  await page.goto("./");
  await expect(page.locator(".hero .training-poster")).toBeVisible();
  expect(scripts).toHaveLength(0);
  await page.goto("./#account");
  await expect(page.getByRole("heading", {name:"Private profiles are being connected.",exact:true})).toBeVisible();
  expect(scripts.some(path => path.includes("/MemberAccount-"))).toBe(true);
});

test("a failed account download offers recovery and leaves the homepage usable", async ({page,context}) => {
  await disableBackend(context);
  await page.route(/\/assets\/MemberAccount-[\w-]+\.js$/, route => route.abort());
  await page.goto("./#account");
  await expect(page.getByRole("button",{name:"Reload screen"})).toBeVisible();
  await page.goto("./#home");
  await expect(page.locator(".hero .training-poster")).toBeVisible();
});

test("keyboard focus stays in the main area during a slow account download", async ({page,context}) => {
  await disableBackend(context);
  let resume!: () => void;
  const pending = new Promise<void>(resolve => { resume = resolve; });
  await page.route(/\/assets\/MemberAccount-[\w-]+\.js$/, async route => {
    await pending;
    await route.continue();
  });
  await page.goto("./");
  await expect(page.locator(".hero .training-poster")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.goto("./#account");
  const main = page.locator("#main-content");
  try {
    await expect(main.getByRole("status")).toBeVisible();
    await expect(main).toBeFocused({ timeout: 3500 });
  } finally {
    resume();
  }
  await expect(main.getByRole("heading", {name:"Private profiles are being connected.",exact:true})).toBeVisible();
  await expect(main.getByRole("heading", { level: 1 })).toBeFocused();
});
