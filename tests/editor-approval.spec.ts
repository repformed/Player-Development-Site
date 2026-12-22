import { expect, test } from "@playwright/test";
import { fixture, state } from "./workoutFixture";

for (const conflict of [false, true]) {
  test(
    "Only the saved quiz can be approved " +
      (conflict ? "after a conflicting edit" : "after changing an answer"),
    async ({ context, page, baseURL }) => {
      if (new URL(baseURL!).hostname !== "127.0.0.1")
        throw Error("Local fixtures only");
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === new URL(baseURL!).origin
          ? route.continue()
          : route.abort(),
      );
      const data = state();
      await fixture(context, data, "owner");
      let saves = 0;
      let releases = 0;
      const question = {
        prompt: "How many yards for a first down from first and ten?",
        choices: ["Five", "Ten", "Fifteen"],
        answer: 1,
        feedback: "The line to gain is ten yards away.",
        diagram: "choices",
      };
      await context.route("**/rest/v1/lesson_quiz_drafts*", async (route) => {
        const r = route.request();
        if (r.method() === "GET")
          return route.fulfill({
            json: [{ football_iq: true, revision: 4, questions: [question] }],
          });
        expect(r.method()).toBe("PATCH");
        expect(new URL(r.url()).searchParams.get("revision")).toBe("eq.4");
        expect(r.postDataJSON().questions[0].choices[2]).toBe("Twenty");
        saves++;
        return route.fulfill({ json: conflict ? [] : [{ revision: 5 }] });
      });
      await context.route(
        "**/rest/v1/rpc/release_lesson_quiz",
        async (route) => {
          releases++;
          expect(route.request().postDataJSON().expected_revision).toBe(5);
          await route.fulfill({ json: null });
        },
      );
      await page.goto("./?source=app#content-review");
      await page
        .getByRole("button", { name: "Preview & review" })
        .first()
        .click();
      const modal = page.getByRole("dialog");
      await modal.locator("summary").filter({ hasText: "Lesson quiz" }).click();
      const button = (name: string) =>
        modal.getByRole("button", { name, exact: true });
      const approve = button("Approve saved quiz");
      await expect(approve).toBeEnabled();
      const choice = modal.getByLabel("Choice 3");
      await choice.fill("  tEN ");
      await expect(approve).toBeDisabled();
      await expect(button("Save quiz draft")).toBeDisabled();
      await expect(modal).toContainText("distinct choices");
      await choice.fill("Twenty");
      await button("Add question").click();
      await expect(button("Preview as athlete")).toBeDisabled();
      await button("Remove blank question").click();
      await button("Preview as athlete").click();
      await expect(approve).toBeDisabled();
      await expect(modal.getByRole("button", { name: "Twenty" })).toBeVisible();
      await button("Close preview").click();
      await button("Save quiz draft").click();
      if (conflict) {
        await expect(modal).toContainText("Another editor saved changes");
        await expect(approve).toBeDisabled();
        await expect(choice).toHaveValue("Twenty");
      } else {
        await expect(modal).toContainText("Quiz draft saved");
        await approve.click();
        await expect(modal).toContainText("Quiz approved");
      }
      expect(saves).toBe(1);
      expect(releases).toBe(conflict ? 0 : 1);
    },
  );
}
