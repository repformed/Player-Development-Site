import { expect, test } from "@playwright/test";
import { fixture, state, profileId, uid } from "./workoutFixture";

test.use({ serviceWorkers: "block" });
for (const role of ["athlete", "parent"] as const) {
  test(role + " recovers weekly cards and video access after an outage", async ({ page, context, baseURL }) => {
    // Video assignment UI is gated on the stage origin. Serve only local
    // build bytes at that origin. Never send a request to hosted staging.
    if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw Error("Loopback required");
    const stage = "https://repformed-v2-stage-20261216.pages.dev";
    await context.route("**/*", route => route.abort());
    await context.route(stage + "/**", async route => {
      const source = new URL(route.request().url());
      const local = new URL(baseURL);
      local.pathname = source.pathname;
      local.search = source.search;
      const response = await context.request.get(local.href, { maxRedirects: 0 });
      return route.fulfill({ response });
    });
    const parent = role === "parent";
    await fixture(context, state(), role, parent ? undefined : uid(88), true, parent ? true : profileId);
    let reads = 0, saves = 0, offline = true;
    await context.route("**/rpc/profile_lesson_quizzes", r => r.fulfill({ json: [] }));
    await context.route("**/rpc/fictional_video_access", r => offline ? r.abort("internetdisconnected") : r.fulfill({ json: [] }));
    await context.route("**/rpc/fictional_practice_cards", route => {
      if (++reads === 1) return route.abort("internetdisconnected");
      return route.fulfill({ json: [24, 13].flatMap(wk => [1, 2].map(session_no => ({
        wk, track: "Skill movement", session_no, title: "Ready base",
        steps: "Practice solo. Picture the line.", checkpoint: "Feet under hips",
        signed_at: saves && wk === 13 && session_no === 1 ? "2026-12-26T12:00:00Z" : null,
        can_sign: parent,
      }))) });
    });
    await context.route("**/rpc/fictional_practice_sign", route => {
      expect(route.request().postDataJSON()).toMatchObject({
        target: profileId, chosen_session: 1, chosen_week: 13, chosen_track: "Skill movement",
      });
      // Simulate the first response being lost after the write.
      if (++saves === 1) return route.abort("connectionreset");
      return route.fulfill({ json: true });
    });
    await page.goto(stage + "/?source=app#workspace");
    await page.getByRole("button", { name: "Retry practice cards" }).click();
    const list = page.getByRole("region", { name: "Weekly practice cards" });
    await expect(list.getByText(/Videos could not load/)).toBeVisible();
    await list.locator("select").selectOption("13");
    await list.locator("summary").first().click();
    await expect(list.getByText(/Practice solo/).first()).toBeVisible();
    offline = false;
    await list.getByRole("button", { name: "Retry videos" }).click();
    await expect(list.getByText(/Videos could not load/)).toHaveCount(0);
    const button = list.getByRole("button", { name: "Confirm A · Ready base" });
    if (!parent) {
      await expect(list.locator("button").filter({ hasText: "Confirm" })).toHaveCount(0);
      expect(saves).toBe(0);
      return;
    }
    await button.click();
    await expect(list).toContainText("Could not confirm the save");
    await expect(list).toContainText("0 of 2 confirmed");
    await button.click();
    await expect(list).toContainText("1 of 2 confirmed");
    await expect(list.locator("select")).toHaveValue("13");
    await page.reload();
    await expect(list).toContainText("0 of 2 confirmed");
    await list.locator("select").selectOption("13");
    await expect(list).toContainText("1 of 2 confirmed");
    expect(saves).toBe(2);
  });
}

test("owner retries a failed refresh and retains four athletes and eight grades", async ({ page, context }) => {
  await fixture(context, state(), "owner", undefined, true);
  let reads = 0;
  await context.route("**/rpc/lesson_quiz_grades", route => {
    if (++reads === 2) return route.fulfill({ status: 400, json: { message: "Report unavailable" } });
    return route.fulfill({ json: Array.from({ length: 8 }, (_, n) => ({
      nickname: "Pilot " + Math.floor(n / 2), profile_id: uid(50 + Math.floor(n / 2)),
      resource_id: uid(10 + n % 2), ordinal: 1 + n % 2,
      title: "Football IQ | Lesson " + (1 + n % 2) + ": Practice",
      submitted_at: "2026-12-26T18:00:00Z", correct: n === 0 && reads > 2 ? 5 : 4,
      total: 5, review: [],
    })) });
  });
  await page.goto("./?source=app#workspace");
  const groups = page.locator(".owner-report-list .owner-grade-row");
  const scores = groups.locator(".owner-grade-scores li");
  await expect(groups).toHaveCount(4);
  await expect(scores).toHaveCount(8);
  await expect(scores.first()).toContainText("80%");
  await expect(page.getByText("Results could not be loaded.")).toBeVisible({ timeout: 12000 });
  await page.getByRole("button", { name: "Retry grades" }).click();
  await expect(groups).toHaveCount(4);
  await expect(scores).toHaveCount(8);
  await expect(scores.first()).toContainText("100%");
  await page.reload();
  await expect(scores).toHaveCount(8);
  await expect(scores.first()).toContainText("100%");
});
