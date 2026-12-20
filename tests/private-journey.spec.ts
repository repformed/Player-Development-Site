import { test, expect } from "@playwright/test";
import { fixture, state, profileId, uid } from "./workoutFixture";
const url = "./?source=app#workspace";
test.beforeEach(async ({ context, baseURL }) => {
  if (new URL(baseURL!).hostname !== "127.0.0.1")
    throw Error("Local fixtures only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(baseURL!).origin
      ? r.continue()
      : r.abort(),
  );
});
test("athlete interrupted quiz save and lower retake", async ({
  page,
  context,
}) => {
  const data = state();
  await fixture(context, data, "athlete", uid(88), true, profileId);
  const lesson = data.resources[0];
  lesson.content.title = "Repformed Football IQ | Lesson 1: Test";
  let starts = 0,
    saves = 0,
    best = 0;
  const stored = new Map<string, number>();
  await context.route("**/rest/v1/rpc/*", async (r) => {
    const req = r.request();
    const name = req.url().split("/").pop();
    const send = (json: unknown) => r.fulfill({ json });
    if (name === "package_iq_lessons") return send([lesson]);
    if (name === "profile_lesson_quizzes")
      return send([{ resource_id: lesson.id }]);
    if (name === "athlete_iq_progress")
      return send(
        best
          ? [{ resource_id: lesson.id, watched: true, best_percent: best }]
          : [],
      );
    if (name === "showcase_week_one") return send([]);
    if (name === "athlete_has_recording") return send(false);
    if (name === "start_lesson_quiz")
      return send({
        id: uid(70 + ++starts),
        questions: [
          {
            prompt: "Fictional test item",
            choices: ["Yes", "No"],
            diagram: "choices",
          },
        ],
      });
    if (name === "submit_lesson_quiz") {
      const { picks, attempt } = req.postDataJSON();
      if (!stored.has(attempt)) stored.set(attempt, picks[0] === 0 ? 1 : 0);
      best = Math.max(best, 100 * stored.get(attempt)!);
      if (++saves === 1)
        return r.fulfill({ status: 503, json: { message: "Lost response" } });
      return send(stored.get(attempt));
    }
    return r.fallback();
  });
  await page.goto(url);
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await btn("Take quiz").click({ timeout: 5000 });
  await btn("Yes").click();
  await btn("Submit quiz").click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not save" }),
  ).toBeVisible();
  await btn("Submit quiz").click();
  await expect(page.getByText("1 of 1 correct")).toBeVisible();
  await btn("Retake quiz").click();
  await btn("No").click();
  await btn("Submit quiz").click();
  await expect(page.getByText("0 of 1 correct")).toBeVisible();
  await expect(page.getByText(/Best 100%/)).toBeVisible();
  expect(stored.size).toBe(2);
  expect(saves).toBe(3);
  await page.reload();
  await expect(page.getByText(/Best 100%/)).toBeVisible();
});
test("expired local fictional session hides progress and restores after session renewal", async ({
  page,
  context,
}) => {
  const data = state();
  await fixture(context, data, "parent", undefined, true);
  await page.goto(url);
  const progress = page.getByRole("heading", { name: "Progress calendar" });
  await expect(progress).toBeVisible();
  let calls = 0;
  await context.route("**/auth/v1/token*", async (r) => {
    calls++;
    await r.fulfill({
      status: 400,
      json: {
        code: "refresh_token_not_found",
        message: "Expired fictional refresh token",
      },
    });
  });
  await page.evaluate(() => {
    const k = "sb-separate-demo-auth-token";
    const session = JSON.parse(localStorage.getItem(k)!);
    session.expires_at = 1;
    localStorage.setItem(k, JSON.stringify(session));
  });
  await page.reload();
  await expect.poll(() => calls).toBeGreaterThan(0);
  await expect(progress).toHaveCount(0);
  await expect(page.getByText("Fictional Pilot", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Sign in securely" }),
  ).toBeVisible();
  await page.evaluate(() =>
    sessionStorage.removeItem("repformed.test-session-seeded"),
  );
  await page.reload();
  await expect(progress).toBeVisible();
});
