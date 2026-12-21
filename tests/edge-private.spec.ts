import { expect, test } from "@playwright/test";
import { fixture, profileId, state, uid } from "./workoutFixture";
test("checklist outage must not mark a pending movement workout complete", async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!);
  if (origin.hostname !== "127.0.0.1") throw Error("Local fictional data only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin.origin
      ? r.continue()
      : r.abort(),
  );
  const data = state();
  await fixture(context, data, "parent", undefined, false, true);
  await context.route("**/rest/v1/rpc/parent_iq_calendar", (r) =>
    r.fulfill({
      json: {
        profile_id: profileId,
        access_started_at: "2026-12-14T09:00:00Z",
        monday: "2026-12-14",
        week: 1,
        lessons: [1, 2].map((n) => ({
          id: uid(88 + n),
          n,
          title: "Lesson " + n + ": Test",
          watched: true,
          best: 100,
          attempts: [{ grade: 100, date: "2026-12-15T09:00:00Z" }],
        })),
      },
    }),
  );
  let fail = false;
  await context.route("**/rest/v1/rpc/showcase_week_one", (r) =>
    fail
      ? r.fulfill({ status: 400, json: { message: "Fictional outage" } })
      : r.fulfill({
          json: [
            {
              item: "test",
              title: "Pending test movement",
              kind: "Movement workout",
              finished_at: null,
            },
          ],
        }),
  );
  await page.goto("./?source=app#workspace");
  const checklist = page.locator(".rf-week-check");
  await expect(checklist).toContainText("Pending test movement");
  await expect(checklist).toContainText("4 of 5 complete");
  fail = true;
  await page.reload();
  await expect(
    page.locator('.rf-week-check, [aria-label="Progress recovery"]').first(),
  ).toBeVisible();
  const retry = page.getByRole("button", { name: "Retry progress" });
  await expect(retry).toBeVisible();
  await expect(
    checklist.getByText("Week complete", { exact: true }),
  ).toHaveCount(0);
  fail = false;
  await retry.click();
  await expect(checklist).toContainText("4 of 5 complete");
  await expect(checklist).toContainText("Pending test movement");
});

test("A partial release cannot announce the next week before retry returns both lessons", async ({
  baseURL,
  context,
  page,
}) => {
  if (new URL(baseURL!).hostname !== "127.0.0.1")
    throw Error("Local fixtures only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(baseURL!).origin
      ? r.continue()
      : r.abort(),
  );
  const data = state();
  data.resources = data.resources.slice(0, 4);
  for (const [i, row] of data.resources.entries())
    row.content.title =
      "Repformed Football IQ | Lesson " + (i + 1) + ": Fictional";
  await fixture(context, data, "athlete", uid(88), true, profileId);
  let saved = false,
    complete = false,
    submissions = 0;
  await context.route("**/rest/v1/rpc/*", async (route) => {
    const available = data.resources.slice(0, saved ? (complete ? 4 : 3) : 2);
    const send = (json: unknown) => route.fulfill({ json });
    switch (route.request().url().split("/").pop()) {
      case "package_iq_lessons":
        return send(available);
      case "profile_lesson_quizzes":
        return send(available.map((row) => ({ resource_id: row.id })));
      case "athlete_iq_progress":
        return send(
          available.map((row, index) => ({
            resource_id: row.id,
            watched: true,
            ordinal: index + 1,
            best_percent: index === 0 || (saved && index === 1) ? 100 : null,
          })),
        );
      case "showcase_week_one":
        return send([]);
      case "athlete_has_recording":
        return send(false);
      case "start_lesson_quiz":
        return send({
          id: uid(70),
          questions: [
            {
              prompt: "Fictional item",
              choices: ["Alpha", "Beta"],
              diagram: "choices",
            },
          ],
        });
      case "submit_lesson_quiz":
        submissions++;
        saved = true;
        return send(1);
      default:
        return route.fallback();
    }
  });
  await page.goto("./?source=app#workspace");
  const lessons = page.getByRole("region", { name: "Lessons", exact: true });
  const confirmation = lessons.getByText(
    "Quiz saved. 1 of 1 correct. Week 2 is now open.",
  );
  await expect(lessons).toContainText("Week 1");
  await expect(confirmation).toHaveCount(0);
  await lessons.locator("summary").filter({ hasText: "Lesson 2:" }).click();
  for (const name of ["Take quiz", "Alpha", "Submit quiz"])
    await lessons.getByRole("button", { name, exact: true }).click();
  const retry = page.getByRole("button", { name: "Retry", exact: true });
  await expect(retry).toBeVisible();
  await expect(confirmation).toHaveCount(0);
  await expect(lessons).toContainText("Week 1");
  await expect(lessons).toContainText("2 of 2 quizzes passed");
  await expect(lessons).not.toContainText("Lesson 3");
  complete = true;
  await retry.click();
  await expect(confirmation).toBeFocused();
  await expect(lessons).toContainText("0 of 2 quizzes passed");
  await expect(lessons).toContainText("Lesson 3");
  await expect(lessons).toContainText("Lesson 4");
  expect(submissions).toBe(1);
});
