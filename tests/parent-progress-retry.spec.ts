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
