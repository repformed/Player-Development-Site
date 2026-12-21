import { test, expect } from "@playwright/test";
import { fixture, state, uid } from "./workoutFixture";

const rows = Array.from({ length: 4 }, (_, i) => ({
  athlete_name: "Fixture " + i,
  athlete_id: uid(40 + i),
  client_id: uid(70 + Math.floor(i / 2)),
  client_label: "Family " + Math.floor(i / 2),
  workout_title: null,
  workout_id: null,
  age_group: "18+",
  position: "Quarterback",
  next_action: "Assign workout",
}));
const roster = {
  source: "account_backend",
  scope: "all_repformed_clients",
  coaches: [],
  rows: [
    ...rows.map((r, i) => ({
      ...r,
      client_id: uid(80 + i),
      athlete_id: null,
      athlete_name: null,
    })),
    ...rows,
  ],
};
const grades = rows.flatMap((r, i) =>
  [1, 2].map((n) => ({
    profile_id: r.athlete_id,
    nickname: r.athlete_name,
    correct: i + n,
    total: 5,
    resource_id: uid(60 + n),
    title: "Lesson " + n,
    ordinal: n,
    review: [],
    submitted_at: "2026-12-19T08:00:00Z",
  })),
);

for (const failure of ["none", "missing", "duplicate", "unavailable"]) {
  test(
    "first-load grades and fresh read-only roster · " + failure,
    async ({ page, context, baseURL }) => {
      const origin = new URL(baseURL!);
      if (origin.hostname !== "127.0.0.1") throw Error("Isolated testing only");
      await context.route("**/*", (r) =>
        new URL(r.request().url()).origin === origin.origin
          ? r.continue()
          : r.abort(),
      );
      await fixture(context, state(), "owner");
      await context.route("**/content-config.json", (r) =>
        r.fulfill({
          json: {
            enabled: true,
            url: "https://separate-demo.supabase.co",
            publishableKey: "sb_publishable_fixture_only",
            membersEnabled: true,
            membersSignupEnabled: false,
            staffRosterEnabled: true,
            rosterSummaryOnly: true,
          },
        }),
      );
      let lists = 0,
        reports = 0,
        deniedCalls = 0;
      await context.route("**/rest/v1/rpc/*", async (r) => {
        const action = new URL(r.request().url()).pathname.split("/").pop();
        if (action === "lesson_quiz_grades") {
          reports++;
          return r.fulfill({ json: grades });
        }
        if (action === "staff_client_service_roster") {
          lists++;
          if (lists === 1) return r.fulfill({ json: roster });
          const people = roster.rows.filter((r) => r.athlete_id);
          if (failure === "unavailable")
            return r.fulfill({ status: 403, json: { message: "unavailable" } });
          const selected = { ...people[2], position: "Linebacker" };
          return r.fulfill({
            json: {
              ...roster,
              rows:
                failure === "missing"
                  ? [people[0]]
                  : failure === "duplicate"
                    ? [selected, selected]
                    : [people[1], selected],
            },
          });
        }
        if (
          action === "staff_athlete_service" ||
          action === "assign_athlete_service_coach"
        )
          deniedCalls++;
        return r.fallback();
      });
      await page.goto("./?source=app#workspace");
      const report = page.getByRole("region", { name: "Athlete grades" });
      await expect(report.locator(".owner-grade-row h3")).toHaveText([
        "Fixture 0",
        "Fixture 1",
        "Fixture 2",
        "Fixture 3",
      ]);
      await expect(report.locator(".owner-grade-scores b")).toHaveText([
        "20%",
        "40%",
        "40%",
        "60%",
        "60%",
        "80%",
        "80%",
        "100%",
      ]);
      const panel = page.getByRole("region", {
        name: "Client service dashboard",
      });
      await expect(panel.locator("tbody tr")).toHaveCount(4, { timeout: 3500 });
      expect([lists, reports]).toEqual([1, 1]);
      await panel
        .getByRole("button", { name: "View summary for Fixture 2" })
        .click();
      const dialog = page.getByRole("dialog");
      if (failure === "none") {
        await expect(dialog).toContainText("Linebacker");
        await expect(dialog).toContainText("Fixture 2");
        await expect(dialog).toContainText("No workout assigned");
        await expect(dialog).not.toContainText("Quarterback");
        await expect(
          dialog.getByRole("button", { name: /save|assign/i }),
        ).toHaveCount(0);
      } else {
        await expect(dialog.getByRole("alert")).toContainText(
          /unavailable|could not be loaded/,
        );
        await expect(dialog).not.toContainText("Fixture 2");
        await expect(dialog).not.toContainText("Quarterback");
      }
      expect([lists, reports, deniedCalls]).toEqual([2, 1, 0]);
    },
  );
}
test("Practice preview keeps unavailable completion actions out of the checklist", async ({
  page,
  context,
  baseURL,
}) => {
  const origin = new URL(baseURL!);
  if (origin.hostname !== "127.0.0.1") throw Error("Isolated testing only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin.origin
      ? r.continue()
      : r.abort(),
  );
  const data = state();
  const { profileId } = await import("./workoutFixture");
  await fixture(context, data, "athlete", uid(88), true, profileId);
  await context.route("**/content-config.json", (r) =>
    r.fulfill({
      json: {
        enabled: true,
        url: "https://separate-demo.supabase.co",
        publishableKey: "sb_publishable_fixture_only",
        membersEnabled: true,
        membersSignupEnabled: false,
        practicePreviewOnly: true,
      },
    }),
  );
  await context.route("**/rest/v1/rpc/showcase_week_one", (r) =>
    r.fulfill({
      json: [
        {
          item: "lateral-steps",
          kind: "Movement workout",
          title: "Lateral steps",
          finished_at: null,
        },
      ],
    }),
  );
  await page.goto("./?source=app#workspace");
  const panel = page.getByRole("region", { name: "Week 1 practice" });
  await expect(panel).toContainText("completion is not saved");
  await panel.locator("summary").click();
  await expect(panel.locator("video")).toHaveCount(1);
  await expect(
    panel.getByRole("button", { name: "Mark complete" }),
  ).toHaveCount(0);
});

for (const ready of [true, false]) {
  test(
    "Parent checks optional previews with published lessons " + ready,
    async ({ context, page, baseURL }) => {
      const origin = new URL(baseURL!);
      if (origin.hostname !== "127.0.0.1") throw Error("Isolated testing only");
      await context.route("**/*", (r) =>
        new URL(r.request().url()).origin === origin.origin
          ? r.continue()
          : r.abort(),
      );
      const { profileId } = await import("./workoutFixture");
      await fixture(context, state(), "parent", undefined, false, true);
      await context.route("**/content-config.json", (r) =>
        r.fulfill({
          json: {
            enabled: true,
            url: "https://separate-demo.supabase.co",
            publishableKey: "sb_publishable_fixture_only",
            membersEnabled: true,
            membersSignupEnabled: false,
            practicePreviewOnly: true,
          },
        }),
      );
      await context.route("**/rest/v1/rpc/parent_iq_calendar", (r) =>
        r.fulfill({
          json: {
            monday: "2026-12-14",
            week: 1,
            ...(ready
              ? {
                  profile_id: profileId,
                  access_started_at: "2026-12-14T09:00:00Z",
                }
              : {}),
            lessons: ready
              ? [1, 2].map((n) => ({
                  id: uid(88 + n),
                  n,
                  title: "Lesson " + n + ": Fictional",
                  watched: true,
                  best: 100,
                  attempts: [{ grade: 100, date: "2026-12-15T09:00:00Z" }],
                }))
              : [],
          },
        }),
      );
      await context.route("**/rest/v1/rpc/showcase_week_one", (r) =>
        r.fulfill({
          json: [
            {
              item: "lateral-steps",
              title: "Preview footwork",
              kind: "Movement workout",
              finished_at: null,
            },
            {
              item: "receiver-out",
              title: "Preview route",
              kind: "Position drill",
              finished_at: "2026-12-15T15:00:00Z",
            },
          ],
        }),
      );
      await page.goto("./?source=app#workspace");
      const checklist = page.locator(".rf-week-check");
      await expect(checklist).toContainText("Optional practice previews");
      await expect(checklist).not.toContainText("Preview footwork");
      await expect(checklist).not.toContainText("Preview route");
      await expect(
        page.getByLabel("2026-12-15 completed activity"),
      ).toHaveCount(1);
      if (ready) {
        await expect(checklist).toContainText("4 of 4 complete");
        await expect(checklist).toContainText("Week complete");
      } else {
        await expect(checklist).toContainText("pending publication");
        await expect(checklist).not.toContainText("Week complete");
        await expect(checklist.locator("progress")).toHaveCount(0);
      }
    },
  );
}
