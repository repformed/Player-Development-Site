import { stallProgress } from "./stallProgress";
import { expect, test } from "@playwright/test";
import { fixture, profileId, state, uid } from "./workoutFixture";

test("parent retries a failed progress read without refreshing or changing athletes", async ({ context, page }) => {
  const backend = state();
  const siblingId = uid(4);
  backend.profiles.push({
    ...backend.profiles[0],
    id: siblingId,
    nickname: "Fictional Sibling",
  });
  await fixture(context, backend, "parent");
  let failed = false;
  const athleteReads: string[] = [];
  await context.route("**/rest/v1/rpc/parent_iq_calendar", async route => {
    const { athlete } = route.request().postDataJSON();
    athleteReads.push(athlete);
    if (!failed && athlete === siblingId) {
      failed = true;
      return route.fulfill({ status: 503, json: { message: "Synthetic read outage" } });
    }
    return route.fallback();
  });
  let documentLoads = 0;
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) documentLoads++;
  });
  await page.goto("./?source=app#workspace");
  const picker = page.getByLabel("Switch athlete");
  const progress = page.getByRole("heading", { name: "Progress calendar" });
  await expect(progress).toBeVisible();
  await expect(picker).toHaveValue(profileId);
  await picker.selectOption(siblingId);
  await expect(page.getByRole("alert").filter({ hasText: "Progress could not be loaded." })).toBeVisible();
  await expect(progress).toHaveCount(0);
  const retry = page.getByRole("button", { name: "Retry progress", exact: true });
  await expect(retry).toBeVisible({ timeout: 3000 });
  await retry.focus();
  await retry.press("Enter");
  await expect(progress).toBeVisible();
  await expect(picker).toHaveValue(siblingId);
  await expect(retry).toHaveCount(0);
  expect(athleteReads.filter(id => id === siblingId)).toEqual([siblingId, siblingId]);
  expect(documentLoads).toBe(1);
  expect(backend.counts.reports).toBe(0);
});

for (const phase of ["headers", "body"] as const) {
  test("Parent recovers after stalled progress " + phase, async ({ context, page, baseURL }) => {
    if (new URL(baseURL!).hostname !== "127.0.0.1") throw Error("Local fixtures only");
    await context.route("**/*", r =>
      new URL(r.request().url()).origin === new URL(baseURL!).origin ? r.continue() : r.abort());
    await fixture(context, state(), "parent");
    const stall = await stallProgress(page, "parent_iq_calendar", phase);
    let reads = 0;
    page.on("request", request => {
      if (request.url().endsWith("/rpc/parent_iq_calendar")) reads++;
    });
    await page.goto("./?source=app#workspace");
    await stall.timeout();
    const retry = page.getByRole("button", { name: "Retry progress" });
    await expect(retry).toBeVisible();
    await retry.click();
    const calendar = page.getByRole("heading", { name: "Progress calendar" });
    await expect(calendar).toBeVisible();
    await stall.release();
    await expect(calendar).toBeVisible();
    await expect(retry).toHaveCount(0);
    expect(reads).toBe(2);
  });
}
