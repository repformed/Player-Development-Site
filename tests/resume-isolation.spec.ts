import { expect, test } from "@playwright/test";
import { fixture, state, uid, profileId } from "./workoutFixture";

test("A saved workout outage leaves the athlete's lessons available", async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!);
  if (origin.hostname !== "127.0.0.1") throw Error("Isolated test only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin.origin
      ? r.continue()
      : r.abort(),
  );
  const data = state();
  const lessons = data.resources
    .slice(0, 2)
    .map((d, i) => ({
      ...d,
      id: uid(90 + i),
      content: {
        ...d.content,
        title: "Repformed Football IQ | Lesson " + (i + 1) + ": Fictional",
      },
    }));
  await fixture(context, data, "athlete", uid(88), true, profileId);
  let unavailable = true;
  let requests = 0;
  await context.route("**/rest/v1/rpc/*", async (r) => {
    const send = (json: unknown) => r.fulfill({ json });
    switch (r.request().url().split("/").pop()) {
      case "load_practice_resume":
        requests++;
        return unavailable
          ? r.fulfill({
              status: 403,
              json: { message: "Practice unavailable" },
            })
          : send(null);
      case "package_iq_lessons":
        return send(lessons);
      case "athlete_training_plan":
        return send(data.resources.slice(0, 3));
      case "profile_lesson_quizzes":
        return send(lessons.map((d) => ({ resource_id: d.id })));
      case "athlete_iq_progress":
      case "showcase_week_one":
        return send([]);
      case "athlete_has_recording":
        return send(false);
      default:
        return r.fallback();
    }
  });
  await page.goto("./?source=app#workspace");
  const region = page.getByRole("region", { name: "Lessons", exact: true });
  await expect(region).toContainText("Week 1");
  expect(requests).toBeGreaterThan(0);
  const start = page.getByRole("button", { name: "Start workout" });
  await expect(start).toBeDisabled();
  await expect(
    page.getByText(/Saved practice could not be checked/),
  ).toBeVisible();
  unavailable = false;
  await page.getByRole("button", { name: "Refresh workout history" }).click();
  await expect(start).toBeEnabled();
  await expect(region).toContainText("Week 1");
});
