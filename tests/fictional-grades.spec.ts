import { test, expect } from "@playwright/test";
import { fixture, state, uid, profileId } from "./workoutFixture";

test.beforeEach(async ({ context, baseURL }) => {
  if (new URL(baseURL!).hostname !== "127.0.0.1")
    throw Error("Local fixtures only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(baseURL!).origin
      ? r.continue()
      : r.abort(),
  );
});

const results = Array.from({ length: 8 }, (_, n) => ({
  profile_id: uid(40 + Math.floor(n / 2)),
  nickname: "Fictional " + Math.floor(n / 2),
  title: "Lesson " + (1 + (n % 2)),
  correct: 1 + Math.floor(n / 2) + (n % 2),
  total: 5,
  review: [],
  submitted_at: "2026-12-01T08:00:00Z",
}));

for (const outage of [false, true]) {
  test(
    "Owner sees all four athletes and best scores " +
      (outage ? "after retry" : "on first load"),
    async ({ context, page }) => {
      await fixture(context, state(), "owner");
      let reads = 0;
      await context.route("**/rest/v1/rpc/lesson_quiz_grades", async (r) => {
        reads++;
        if (outage && reads <= 4)
          return r.fulfill({
            status: 503,
            json: { message: "Fictional outage" },
          });
        await r.fulfill({ json: [...results, { ...results[7], correct: 1 }] });
      });
      await page.goto("./#workspace");
      if (outage)
        await page.getByRole("button", { name: "Retry grades" }).click();
      const rows = page.locator(".owner-report-list .quiz-grade-list li");
      await expect(rows).toHaveCount(8);
      for (const [i, row] of results.entries()) {
        await expect(rows.nth(i)).toBeVisible();
        await expect(rows.nth(i)).toContainText(row.nickname);
        await expect(rows.nth(i)).toContainText(row.title);
        await expect(rows.nth(i)).toContainText(row.correct * 20 + "%");
      }
      expect(reads).toBe(outage ? 5 : 1);
      await page.locator(".owner-report-list summary").first().click();
      await expect(rows.first()).toBeHidden();
    },
  );
}

test("Parent switches siblings during slow loads and reloads without mixing best scores", async ({
  context,
  page,
}) => {
  const b = state(),
    sibling = uid(4);
  b.profiles.push(
    { ...b.profiles[0], id: sibling, nickname: "Second player" },
    {
      ...b.profiles[0],
      id: uid(9),
      owner_id: uid(8),
      nickname: "Other family",
    },
  );
  await fixture(context, b, "parent", undefined, false, true);
  let slow = false;
  await context.route("**/rest/v1/rpc/parent_iq_calendar", async (r) => {
    const id = r.request().postDataJSON().athlete;
    expect([profileId, sibling]).toContain(id);
    if (slow && id === profileId)
      await new Promise((resolve) => setTimeout(resolve, 600));
    await r.fulfill({
      json: {
        monday: "2026-12-14",
        week: 1,
        lessons: [
          {
            id: uid(81),
            title: "Test lesson",
            n: 1,
            watched: true,
            best: id === profileId ? 60 : 100,
            attempts: [],
          },
        ],
      },
    });
  });
  await page.goto("./?source=app#workspace");
  const picker = page.getByLabel("Switch athlete");
  await expect(picker.locator("option")).toHaveCount(2);
  await expect(page.getByText(/Best grade 60%/)).toBeVisible();
  await picker.selectOption(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  slow = true;
  const read = page.waitForRequest(
    (r) =>
      r.url().endsWith("/parent_iq_calendar") &&
      r.postDataJSON().athlete === profileId,
  );
  await picker.selectOption(profileId);
  await read;
  await expect(page.getByText(/Best grade 100%/)).toHaveCount(0);
  await picker.selectOption(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  await page.waitForTimeout(750);
  await expect(page.getByText(/Best grade 60%/)).toHaveCount(0);
  await page.reload();
  await expect(picker).toHaveValue(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  await expect(page.getByText(/Best grade 60%|Other family/)).toHaveCount(0);
});
