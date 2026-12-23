import { test, expect } from "@playwright/test";
import { fixture, profileId, state, uid } from "./workoutFixture";
for (const canSign of [false, true])
  test(
    "Weekly practice cards, parent rights " + canSign,
    async ({ page, context, baseURL }) => {
      if (new URL(baseURL!).hostname !== "127.0.0.1")
        throw Error("Loopback only");
      await context.route("**/*", (r) =>
        new URL(r.request().url()).origin === new URL(baseURL!).origin
          ? r.continue()
          : r.abort(),
      );
      const d = state();
      await fixture(context, d, "athlete", uid(88), true, profileId);
      let saved = false,
        writes = 0;
      await page.route("**/rest/v1/rpc/fictional_practice_cards*", (r) =>
        r.fulfill({
          json: [2, 1].map((wk) => ({
            wk,
            session_no: 1,
            title: "Read the ball",
            track: "Defensive line",
            steps: "Watch the ball.",
            checkpoint: "Wait for movement",
            can_sign: canSign,
            signed_at: saved && wk === 1 ? "today" : null,
          })),
        }),
      );
      await page.route("**/rest/v1/rpc/fictional_practice_sign*", (r) => {
        const body = r.request().postDataJSON();
        writes++;
        saved =
          body.target === profileId &&
          body.chosen_week === 1 &&
          body.chosen_track === "Defensive line" &&
          body.chosen_session === 1;
        return r.fulfill({ json: saved });
      });
      await page.goto("./?source=app#workspace");
      const region = page
        .getByRole("region", { name: "Weekly practice cards" })
        .first();
      await expect(region).toContainText("Week 2 of 24");
      await region.getByRole("combobox").selectOption("1");
      await region.locator("summary").click();
      await expect(region.getByText("Watch the ball.")).toBeVisible();
      const confirm = region.getByRole("button", { name: /Confirm A/ });
      if (canSign) {
        await confirm.click();
        await expect(region).toContainText("1 of 1 confirmed");
        await page.reload();
        await region.getByRole("combobox").selectOption("1");
        await expect(region).toContainText("1 of 1 confirmed");
        expect(writes).toBe(1);
      } else {
        await expect(confirm).toHaveCount(0);
        expect(writes).toBe(0);
      }
    },
  );
