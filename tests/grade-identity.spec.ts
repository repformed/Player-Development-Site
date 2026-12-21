import { expect, test } from "@playwright/test";
import { fixture, profileId, state, uid } from "./workoutFixture";

test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!);
  if (origin.hostname !== "127.0.0.1") throw Error("Only local fictional data");
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin.origin
      ? route.continue()
      : route.abort(),
  );
});

test("Owner distinguishes repeated titles, keeps the highest per lesson and shows the true pass boundary", async ({
  context,
  page,
}) => {
  const data = state();
  await fixture(context, data, "owner");
  const row = {
    profile_id: profileId,
    nickname: "Same athlete",
    title: "Reading space",
    review: [],
    submitted_at: "2026-12-14T06:00:00Z",
  };
  await context.route("**/rest/v1/rpc/lesson_quiz_grades", (r) =>
    r.fulfill({
      json: [
        { ...row, resource_id: uid(31), ordinal: 2, correct: 4, total: 5 },
        { ...row, resource_id: uid(30), ordinal: 1, correct: 39, total: 49 },
        { ...row, resource_id: uid(31), ordinal: 2, correct: 1, total: 5 },
      ],
    }),
  );
  await page.goto("./#workspace");
  const rows = page.locator(".owner-report-list .owner-grade-scores li");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Lesson 1: Reading space");
  await expect(rows.first()).toContainText("79.6%");
  await expect(rows.first()).toContainText("Retry needed");
  await expect(rows.last()).toContainText("Lesson 2: Reading space");
  await expect(rows.last()).toContainText("80%");
  await expect(rows.last()).toContainText("Passed");
  await page.reload();
  await expect(rows).toHaveCount(2);
});

test("Renaming a lesson cannot change the player's displayed week or hide its actual partner", async ({
  page,
  context,
}) => {
  const d = state();
  d.resources = d.resources.slice(0, 4);
  const titles = ["Basics", "Alignment", "Lesson 47: Leverage", "Pursuit"];
  for (const [i, r] of d.resources.entries()) r.content.title = titles[i];
  await fixture(context, d, "athlete", uid(88), true, profileId);
  await context.route("**/rest/v1/rpc/*", (r) => {
    const send = (json: unknown) => r.fulfill({ json });
    switch (r.request().url().split("/").pop()) {
      case "package_iq_lessons":
        return send(d.resources);
      case "profile_lesson_quizzes":
        return send(d.resources.map((x) => ({ resource_id: x.id })));
      case "athlete_iq_progress":
        return send(
          d.resources.map((x, i) => ({
            resource_id: x.id,
            watched: true,
            ordinal: i + 1,
            best_percent: i < 2 ? 100 : i === 2 ? 79.5918367 : null,
          })),
        );
      case "showcase_week_one":
        return send([]);
      case "athlete_has_recording":
        return send(false);
      default:
        return r.fallback();
    }
  });
  await page.goto("./?source=app#workspace");
  const lessons = page.getByRole("region", { name: "Lessons", exact: true });
  await expect(
    lessons.getByRole("heading", { name: "Football IQ · Week 2", exact: true }),
  ).toBeVisible();
  await expect(
    lessons.getByText("0 of 2 quizzes passed", { exact: false }),
  ).toBeVisible();
  const row = lessons
    .locator("summary")
    .filter({ hasText: "Lesson 3: Leverage" });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Retry needed · Best 79.6%");
  await expect(
    lessons.locator("summary").filter({ hasText: "Lesson 4: Pursuit" }),
  ).toBeVisible();
  await expect(lessons).not.toContainText("Lesson 47");
});

test("Parent keeps a below-threshold best visibly below 80 and uses the calendar slot", async ({
  page,
  context,
}) => {
  await fixture(context, state(), "parent", undefined, false, true);
  await context.route("**/rest/v1/rpc/parent_iq_calendar", (r) =>
    r.fulfill({
      json: {
        monday: "2026-12-14",
        week: 1,
        lessons: [
          {
            id: uid(42),
            n: 1,
            title: "Lesson 47: Leverage",
            watched: true,
            best: 79.5918367,
            attempts: [],
          },
          {
            id: uid(44),
            n: 2,
            title: "Leverage",
            watched: true,
            best: 80,
            attempts: [],
          },
        ],
      },
    }),
  );
  await page.goto("./#workspace");
  const rows = page.locator("article.rf-lesson");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Best grade 79.6% · Retry needed");
  await expect(rows.first()).toContainText("Lesson 1: Leverage");
  await expect(rows.last()).toContainText("Lesson 2: Leverage");
  await expect(rows.last()).toContainText("Best grade 80% · Passed");
});

test("A full season keeps the current pair first and makes history keyboard accessible", async ({
  page,
  context,
}) => {
  await fixture(context, state(), "parent", undefined, false, true);
  await context.route("**/rest/v1/rpc/parent_iq_calendar", (r) =>
    r.fulfill({
      json: {
        monday: "2026-07-06",
        week: 24,
        lessons: Array.from({ length: 48 }, (_, i) => ({
          id: uid(200 + i),
          n: i + 1,
          title: "Leverage",
          watched: true,
          best: i === 47 ? 100 : 80,
          attempts: [],
        })),
      },
    }),
  );
  await page.goto("./#workspace");
  const rows = page.locator("article.rf-lesson:visible");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Lesson 47: Leverage");
  await expect(rows.last()).toContainText("Lesson 48: Leverage");
  await expect(rows.last()).toContainText("Best grade 100% · Passed");
  const toggle = page.locator("details.rf-history > summary");
  await expect(toggle).toHaveText("Earlier weeks (23)");
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(48);
  await expect(rows.nth(46)).toContainText("Lesson 1: Leverage");
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(2);
  await expect(page.locator(".rf-calendar").first()).toBeVisible();
});
