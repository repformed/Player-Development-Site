import { test, expect } from "@playwright/test";
import { fixture, state, profileId, uid } from "./workoutFixture";

test("Retry saves a finished lesson after an interrupted request without replaying it", async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!).origin;
  if (new URL(origin).hostname !== "127.0.0.1")
    throw Error("Local fixtures only");
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const data = state();
  await fixture(context, data, "athlete", uid(88), true, profileId);
  const lesson = data.resources[0];
  lesson.content.title = "Repformed Football IQ | Lesson 1: Test";
  lesson.asset_type = "video/webm";
  lesson.asset_name = "fictional-video.webm";
  let saves = 0;
  await context.route("**/storage/v1/object/sign/**", (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          json: {
            signedURL:
              "/object/sign/training-media/fictional-video.webm?token=fictional",
          },
        })
      : route.fulfill({
          path: "tests/fixtures/fictional-video.webm",
          contentType: "video/webm",
        }),
  );
  await context.route("**/rest/v1/rpc/*", async (route) => {
    const req = route.request();
    const send = (json: unknown) => route.fulfill({ json });
    switch (new URL(req.url()).pathname.split("/").pop()) {
      case "package_iq_lessons":
        return send([lesson]);
      case "profile_lesson_quizzes":
        return send([{ resource_id: lesson.id }]);
      case "athlete_iq_progress":
        return send([
          { resource_id: lesson.id, watched: saves >= 2, best_percent: null },
        ]);
      case "showcase_week_one":
        return send([]);
      case "athlete_has_recording":
        return send(false);
      case "finish_lesson_video":
        expect(req.postDataJSON()).toMatchObject({
          athlete: profileId,
          lesson: lesson.id,
        });
        saves++;
        if (saves === 1)
          return route.fulfill({
            status: 503,
            json: { message: "Temporary failed save" },
          });
        return route.fulfill({ status: 204 });
      default:
        return route.fallback();
    }
  });
  await page.goto("./?source=app#workspace");
  await expect(page.getByText(/Video to watch/)).toBeVisible();
  const movie = page.getByRole("region", { name: "Lessons" }).locator("video");
  await expect(movie).toBeVisible();
  await movie.focus();
  await movie.press("Space");
  const error = page.getByText("Video completion could not be saved.", {
    exact: true,
  });
  await expect(error).toBeVisible();
  expect(saves).toBe(1);
  await page
    .getByRole("button", { name: "Retry saving video", exact: true })
    .click();
  await expect(page.getByText(/Video watched/)).toBeVisible();
  await expect(error).toHaveCount(0);
  expect(saves).toBe(2);
  await page.reload();
  await expect(page.getByText(/Video watched/)).toBeVisible();
  expect(saves).toBe(2);
});
