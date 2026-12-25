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
