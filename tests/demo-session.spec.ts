import { test, expect } from "@playwright/test";
import { fixture, state, profileId } from "./workoutFixture";

for (const role of ["parent", "athlete", "owner"]) {
  test(`Restored ${role} sessions keep fictional practice separate from the personal dashboard`, async ({
    context,
    page,
    baseURL,
  }) => {
    const origin = new URL(baseURL!);
    if (origin.hostname !== "127.0.0.1")
      throw Error("Isolated fictional sessions only");
    await context.route("**/*", (r) =>
      new URL(r.request().url()).origin === origin.origin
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
    const reads: string[] = [];
    page.on("request", (r) => {
      const path = new URL(r.url()).pathname;
      if (
        /\/(member_accounts|player_profiles|athlete_account_context|parent_iq_calendar|lesson_quiz_grades|profile_workout_assignment)$/.test(
          path,
        )
      )
        reads.push(path);
    });
    const demo = page.locator("main.customer-demo");
    const check = async () => {
      await expect(
        page.locator('header a[href="#workspace"]').first(),
      ).toBeAttached();
      await expect(
        demo.getByRole("heading", { name: "Explore fictional practice." }),
      ).toBeVisible();
      await expect(
        demo.locator(".family-athlete-choice.selected"),
      ).toContainText("Avery");
      await expect(
        page.getByText("Fictional Pilot", { exact: true }),
      ).toHaveCount(0);
      expect(reads).toEqual([]);
      expect(data.counts.reports).toBe(0);
    };
    await page.goto("./#demo");
    await check();
    await page.reload();
    await check();
    await page.goto("./#family-demo");
    await expect(page).toHaveURL(/#demo$/);
    await check();
    const back = demo.getByRole("link", {
      name: "Back to dashboard",
      exact: true,
    });
    await expect(back).toHaveAttribute("href", "#workspace");
    await expect(
      demo.getByRole("link", { name: "Member sign-in" }),
    ).toHaveCount(0);
    if (role !== "owner") {
      const account = page.waitForRequest((r) =>
        new URL(r.url()).pathname.endsWith("/member_accounts"),
      );
      await back.click();
      await account;
      await expect(demo).toHaveCount(0);
      await expect(page.locator(".demo-strip")).toHaveCount(0);
    }
  });
}
