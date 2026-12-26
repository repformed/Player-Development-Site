import { expect, test } from "@playwright/test";
import { fixture, profileId, state, uid } from "./workoutFixture";

test("A newly available pair keeps the last quiz result visible and focused", async ({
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
  let saved = false;
  await context.route("**/rest/v1/rpc/*", async (route) => {
    const available = data.resources.slice(0, saved ? 4 : 2);
    const send = (json: unknown) => route.fulfill({ json });
    switch (route.request().url().split("/").pop()) {
      case "package_iq_lessons":
        return send(available);
      case "profile_lesson_quizzes":
        return send(available.map((row) => ({ resource_id: row.id })));
      case "athlete_iq_progress":
        return send(
          available
            .slice(0, saved ? 2 : 1)
            .map((row) => ({
              resource_id: row.id,
              watched: true,
              best_percent: 100,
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
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toBeInViewport();
  await expect(lessons).toContainText("0 of 2 quizzes passed");
  await page.reload();
  await expect(lessons).toContainText("Week 2");
  await expect(confirmation).toHaveCount(0);
});
