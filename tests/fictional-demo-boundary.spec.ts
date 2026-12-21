import { test, expect } from "@playwright/test";
import { fixture, state, profileId } from "./workoutFixture";

for (const role of ["parent", "athlete", "owner"]) {
  for (const route of ["demo", "demo-lesson"]) {
    test(`The public #${route} stays fictional with a restored ${role} session`, async ({
      context,
      page,
      baseURL,
    }) => {
      const site = new URL(baseURL!);
      if (site.hostname !== "127.0.0.1")
        throw Error("Fictional local sessions only");
      await context.route("**/*", (r) =>
        new URL(r.request().url()).origin === site.origin
          ? r.continue()
          : r.abort(),
      );
      const data = state();
      await fixture(
        context,
        data,
        role,
        undefined,
        true,
        role === "athlete" ? profileId : true,
      );
      const trainingRequests: string[] = [];
      page.on("request", (req) => {
        const path = new URL(req.url()).pathname;
        if (
          /\/(member_accounts|player_profiles|athlete_workouts|athlete_account_context|parent_iq_calendar|lesson_quiz_grades|profile_workout_assignment)$/.test(
            path,
          )
        )
          trainingRequests.push(path);
      });
      const preview = page.locator("main.customer-demo");
      const dashboard = page.locator('header a[href="#workspace"]').first();
      const check = async () => {
        await expect(dashboard).toBeAttached();
        await expect(preview).toBeVisible();
        await expect(
          preview.getByRole("button", { name: "Preview Avery’s practice" }),
        ).toBeVisible();
        await expect(
          page.getByText("Fictional Pilot", { exact: true }),
        ).toHaveCount(0);
        if (route === "demo-lesson")
          await expect(
            preview.getByRole("heading", { name: /Example lesson/ }),
          ).toBeVisible();
        expect(trainingRequests).toEqual([]);
      };
      await page.goto("./#" + route);
      await check();
      await page.reload();
      await check();
      await page.goto("./#membership");
      await page
        .getByRole("link", { name: "free lesson and quiz", exact: true })
        .click();
      await expect(preview.locator(".learning-example-panel h3")).toBeFocused();
      await preview
        .getByRole("button", { name: "Preview Avery’s practice" })
        .click();
      await expect(
        preview.getByRole("heading", { name: /Next illustrative session/ }),
      ).toBeFocused();
      expect(trainingRequests).toEqual([]);
      expect(data.counts.reports).toBe(0);
      const back = preview.getByRole("link", {
        name: "Back to dashboard",
        exact: true,
      });
      await expect(back).toHaveAttribute("href", "#workspace");
      await expect(
        preview.getByRole("link", { name: "Member sign-in" }),
      ).toHaveCount(0);
      if (role !== "owner") {
        const account = page.waitForRequest((r) =>
          new URL(r.url()).pathname.endsWith("/member_accounts"),
        );
        await back.click();
        await account;
        await expect(preview).toHaveCount(0);
        await expect(page.locator(".demo-strip")).toHaveCount(0);
      }
    });
  }
}
