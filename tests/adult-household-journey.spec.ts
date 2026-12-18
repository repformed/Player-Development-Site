import { expect, test } from "@playwright/test";
import { coachId, fixture, file, userId, id, playerId } from "./videoReviewFixture";

// Approved adult household only. Invitation/profile creation and closed junior gates
// have separate acceptance tests; these contexts never contact the live project.
test("approved adult household completes assigned practice, receives private coach feedback and retains progress", async ({
  page,
  context,
  browser,
}) => {
  const data = { rows: [], workouts: [] };
  const athleteId = id(48);
  const athlete = await fixture(context, "athlete", false, 2, true, athleteId, Date.now, data);
  await page.goto("./?source=app#workspace");
  await expect(
    page.getByRole("heading", {
      name: "Today’s training.",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Start workout", exact: true })
    .click();
  const practice = page.getByRole("dialog");
  await practice.getByRole("checkbox").check();
  await practice.getByRole("button", { name: "Begin workout" }).click();
  await expect(practice.getByText("Set two markers.")).toBeVisible();
  await practice
    .getByRole("button", { name: "Complete drill · Next", exact: true })
    .click();
  await expect(
    practice.getByRole("heading", {
      name: "Fictional next drill 2",
      exact: true,
    }),
  ).toBeVisible();
  // Separate intentional drill completion from the repeated-tap coalescing window.
  await page.waitForTimeout(700);
  await practice
    .getByRole("button", { name: "Finish workout", exact: true })
    .dblclick();
  await expect(practice).toHaveCount(0);
  expect(athlete.counts.reports).toBe(1);
  expect(athlete.workouts).toHaveLength(1);
  expect(athlete.workouts[0]).toMatchObject({ profile_id: playerId, reported_by: athleteId });
  expect(athlete.workouts[0].drill_ids).toHaveLength(2);

  const guardianContext = await browser.newContext({ viewport: page.viewportSize()! });
  const guardian = await fixture(guardianContext, "parent", false, 2, true, userId, Date.now, data);
  const family = await guardianContext.newPage();
  const openRecording = async () => {
    await family.getByRole("button", { name: "Fictional Football IQ lesson" }).click();
    await family.locator("summary", { hasText: /^Record video$/ }).click();
  };
  await family.goto(new URL("./?source=app#workspace", page.url()).href);
  await expect(family.getByRole("heading", { name: "Athlete progress", exact: true })).toBeVisible();
  await expect(family.getByRole("button", { name: /Start workout|Guide and record/ })).toHaveCount(0);
  expect(athlete.workouts[0].status).toBe("pending_parent");
  await family.getByRole("navigation", { name: "App navigation" }).getByRole("link", { name: "Family controls", exact: true }).click();
  await family.locator("summary").filter({ has: family.getByText("Fictional Pilot", { exact: true }) }).click();
  await family.getByRole("link", { name: "Open Fictional Pilot profile", exact: true }).click();
  await family.getByRole("button", { name: "Athlete permissions", exact: true }).click();
  await family.getByRole("button", { name: "Approve workout", exact: true }).click();
  await family.getByRole("dialog").getByRole("button", { name: "Confirm parent review", exact: true }).dblclick();
  await expect(family.getByText("Parent approved", { exact: true })).toBeVisible();
  expect(athlete.workouts[0]).toMatchObject({ status: "approved", reviewed_by: userId, version: 2 });
  await family.getByRole("navigation", { name: "App navigation" }).getByRole("link", { name: "Athlete progress", exact: true }).click();
  await openRecording();
  await family.getByRole("button", { name: "Send a drill video" }).click();
  const video = family.getByRole("dialog");
  await video.getByLabel("Choose drill video").setInputFiles(file);
  await expect(video.getByLabel("Your video preview")).toBeVisible();
  await video
    .getByRole("button", { name: "Send for coach review", exact: true })
    .dblclick();
  await expect(video).toHaveCount(0);
  expect(guardian.rows).toHaveLength(1);
  expect(guardian.counts.uploads).toBe(1);
  await family.reload();
  await openRecording();
  await expect(
    family.getByText("Sent for coach review", { exact: true }),
  ).toBeVisible();

  const coachContext = await browser.newContext();
  try {
    const coach = await fixture(
      coachContext,
      "coach",
      false,
      2,
      false,
      coachId,
      Date.now,
      data,
    );
    const staff = await coachContext.newPage();
    await staff.goto("./?source=app#video-reviews");
    const staffIdentity = await staff.evaluate(
      () =>
        JSON.parse(localStorage.getItem("sb-separate-demo-auth-token")!).user
          .id,
    );
    expect(staffIdentity).toBe(coachId);
    expect(staffIdentity).not.toBe(userId);
    expect(staffIdentity).not.toBe(athleteId);
    await staff.getByRole("button", { name: "Open review" }).click();
    await expect(
      staff.getByLabel("Private athlete practice video"),
    ).toBeVisible();
    await staff
      .getByLabel("Coaching feedback")
      .fill("Keep the walking steps controlled and reset between repetitions.");
    await staff
      .getByRole("button", { name: "Send coaching feedback" })
      .dblclick();
    await expect(staff.getByRole("dialog")).toHaveCount(0);
    expect(coach.counts.feedback).toBe(1);
  } finally {
    await coachContext.close();
  }

  await family.reload();
  await openRecording();
  await expect(
    family.getByText("Keep the walking steps controlled and reset between repetitions.", { exact: true }),
  ).toBeVisible();
  expect(guardian.rows).toHaveLength(1);
  expect(guardian.rows[0]).toMatchObject({profile_id: playerId, submitted_by: userId, status: "reviewed"});
  expect(guardian.counts.reports).toBe(0);
  await family.getByRole("button", { name: /completed activity/ }).click();
  await expect(family.getByText("Practice · Fictional assigned footwork + Fictional next drill 2", { exact: true })).toBeVisible();
  await guardianContext.close();
});
