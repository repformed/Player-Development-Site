import { expect, test } from "@playwright/test";
import { fixture, profileId, state, uid } from "./workoutFixture";

for (const problem of [
  "wrong profile",
  "older response",
  "conflicting attempts",
  "missing partner lesson",
  "unearned next week",
]) {
  test(
    "A parent cannot see a calendar with " + problem,
    async ({ page, context, baseURL }) => {
      const origin = new URL(baseURL!);
      if (origin.hostname !== "127.0.0.1")
        throw Error("Local fictional data only");
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin.origin
          ? route.continue()
          : route.abort(),
      );
      const data = state(),
        sibling = uid(4);
      data.profiles.push({
        ...data.profiles[0],
        id: sibling,
        nickname: "Other sibling",
      });
      await fixture(context, data, "parent", undefined, false, true);
      let mode = "initial";
      await context.route("**/rest/v1/rpc/parent_iq_calendar", (r) => {
        const id = r.request().postDataJSON().athlete;
        const bad = mode === "bad";
        return r.fulfill({
          json: {
            profile_id: bad && problem === "wrong profile" ? sibling : id,
            access_started_at: "2026-12-14T09:00:00Z",
            monday: "2026-12-14",
            week: bad && problem === "unearned next week" ? 2 : 1,
            lessons: (bad && problem === "missing partner lesson"
              ? [1]
              : bad && problem === "unearned next week"
                ? [1, 2, 3, 4]
                : [1, 2]
            ).map((n) => ({
              id: uid(88 + n),
              n,
              title: "Lesson " + n + ": Test",
              watched: true,
              best: bad ? 20 : 100,
              attempts: [
                {
                  grade: bad && problem !== "conflicting attempts" ? 20 : 100,
                  date: "2026-12-15T09:00:00Z",
                },
              ],
            })),
          },
        });
      });
      const refresh = () =>
        page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const scores = page.locator("article.rf-lesson");
      await page.addInitScript(() => {
        new MutationObserver(() => {
          if (
            document
              .querySelector(".rf-progress")
              ?.textContent?.includes("Best grade 20%")
          )
            document.documentElement.dataset.leak = "true";
        }).observe(document, {
          subtree: true,
          childList: true,
          characterData: true,
        });
      });
      await page.goto("./?source=app#workspace");
      await expect(scores.first()).toContainText("Best grade 100%");
      mode = "bad";
      if (problem === "older response") await refresh();
      else await page.reload();
      await expect(
        page.getByRole("button", { name: "Retry progress" }),
      ).toBeVisible({ timeout: 4000 });
      await expect(scores).toHaveCount(0);
      await expect(page.locator("html")).not.toHaveAttribute(
        "data-leak",
        "true",
      );
      if (problem === "older response") {
        await page.getByRole("button", { name: "Retry progress" }).click();
        await expect(
          page
            .getByRole("alert")
            .filter({ hasText: "Progress could not be loaded." }),
        ).toBeVisible();
        await expect(scores).toHaveCount(0);
      }
      mode = "fresh";
      await page.getByRole("button", { name: "Retry progress" }).click();
      await expect(scores.first()).toContainText("Best grade 100%");
      await expect(page.getByLabel("Switch athlete")).toHaveValue(profileId);
    },
  );
}

for (const problem of [
  "stale best",
  "missing result",
  "cleared best",
  "duplicate lesson",
]) {
  test(
    "Invitation calendar protects a retake on focus after " + problem,
    async ({ context, page, baseURL }) => {
      const origin = new URL(baseURL!);
      if (origin.hostname !== "127.0.0.1")
        throw Error("Local fictional data only");
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin.origin
          ? route.continue()
          : route.abort(),
      );
      await fixture(context, state(), "parent", undefined, false, true);
      let mode = "first";
      const ids = new Set<string>();
      await context.route("**/rest/v1/rpc/parent_iq_calendar", (r) => {
        ids.add(r.request().postDataJSON().athlete);
        const bad = mode === "broken";
        const lower = mode === "first" || (bad && problem === "stale best");
        const lesson = {
          id: uid(89),
          title: "Read the field",
          n: 1,
          watched: true,
          best: bad && problem === "cleared best" ? null : lower ? 40 : 100,
          attempts: (lower ? [40] : [100, 40]).map((grade) => ({
            date: "2026-12-16T10:00:00Z",
            grade,
          })),
        };
        const partner = {
          id: uid(90),
          n: 2,
          title: "Form",
          watched: true,
          best: 79.6,
          attempts: [{ date: "2026-12-15T10:00:00Z", grade: 80 }],
        };
        const lessons =
          bad && problem === "missing result"
            ? [partner]
            : bad && problem === "duplicate lesson"
              ? [lesson, lesson]
              : [lesson, partner];
        return r.fulfill({ json: { monday: "2026-12-14", week: 1, lessons } });
      });
      let documents = 0;
      page.on("framenavigated", (f) => {
        if (f === page.mainFrame()) documents++;
      });
      const refresh = () =>
        page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const scores = page.locator("article.rf-lesson");
      await page.goto("./?source=app#workspace");
      await expect(scores.first()).toContainText("Best grade 40%");
      mode = "retake";
      await refresh();
      await expect(scores.first()).toContainText("Best grade 100%");
      await expect(scores.last()).toContainText(
        "Best grade 79.6% · Retry needed",
      );
      mode = "broken";
      await refresh();
      const retry = page.getByRole("button", {
        name: "Retry progress",
        exact: true,
      });
      await expect(retry).toBeVisible({ timeout: 4000 });
      await expect(scores).toHaveCount(0);
      mode = "recovered";
      await retry.press("Enter");
      await expect(scores.first()).toContainText("Best grade 100%");
      await expect(retry).toHaveCount(0);
      expect([...ids]).toEqual([profileId]);
      expect(documents).toBe(1);
    },
  );
}
