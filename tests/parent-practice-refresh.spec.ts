import { expect, test } from "@playwright/test";
import { fixture, state, profileId } from "./workoutFixture";

test("parent confirmation keeps a single current weekly practice list", async ({ context, page }) => {
  await fixture(context, state(), "parent", undefined, true, true);
  let saves = 0;
  await context.route("**/rpc/fictional_video_access", r => r.fulfill({ json: [] }));
  await context.route("**/rpc/fictional_practice_cards", r => r.fulfill({ json: [1, 2].map(session_no => ({
    wk: 1, track: "Skill movement", session_no, title: "Ready base",
    steps: "Practice solo. Picture the line.", checkpoint: "Feet under hips",
    signed_at: saves && session_no === 1 ? "2026-12-26T12:00:00Z" : null, can_sign: true,
  })) }));
  await context.route("**/rpc/fictional_practice_sign", r => {
    expect(r.request().postDataJSON()).toMatchObject({ target: profileId, chosen_session: 1, chosen_week: 1, chosen_track: "Skill movement" });
    saves++;
    return r.fulfill({ json: true });
  });
  await page.goto("./?source=app#workspace");
  const list = page.getByRole("region", { name: "Weekly practice cards" });
  await expect(list).toHaveCount(1);
  await list.locator("summary").first().click();
  await list.getByRole("button", { name: "Confirm A · Ready base" }).click();
  await expect(list).toContainText("1 of 2 confirmed");
  await expect(list.locator("summary").first()).toContainText("Complete");
  await expect(list).toHaveCount(1);
  await page.reload();
  await expect(list).toContainText("1 of 2 confirmed");
  expect(saves).toBe(1);
});
