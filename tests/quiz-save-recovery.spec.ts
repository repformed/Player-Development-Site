import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { fixture, state, uid, profileId } from "./workoutFixture";
const url = "./?source=app#workspace";

test.beforeEach(async ({ context, baseURL }) => {
  if (new URL(baseURL!).hostname !== "127.0.0.1")
    throw Error("Local fixtures only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(baseURL!).origin
      ? r.continue()
      : r.abort(),
  );
});

async function setup(
  context: BrowserContext,
  page: Page,
  failure: "reply" | "refresh" | "early",
) {
  const data = state();
  await fixture(context, data, "athlete", uid(88), true, profileId);
  const lesson = data.resources[0];
  lesson.content.title = "Repformed Football IQ | Lesson 1: Test";
  const ledger = {
    calls: 0,
    commits: 0,
    best: 0,
    stale: failure === "refresh",
  };
  const picked: number[][] = [];
  const id = uid(70);
  await context.route("**/rest/v1/rpc/*", async (r) => {
    const req = r.request();
    const name = req.url().split("/").pop();
    const send = (json: unknown) => r.fulfill({ json });
    if (name === "package_iq_lessons") return send([lesson]);
    if (name === "profile_lesson_quizzes")
      return send([{ resource_id: lesson.id }]);
    if (name === "athlete_iq_progress") {
      if (ledger.commits && ledger.stale)
        return r.fulfill({
          status: 400,
          json: { message: "Fictional read error" },
        });
      return send([
        { resource_id: lesson.id, watched: true, best_percent: ledger.best },
      ]);
    }
    if (name === "showcase_week_one") return send([]);
    if (name === "athlete_has_recording") return send(false);
    if (name === "start_lesson_quiz")
      return send({
        id,
        questions: [
          {
            prompt: "Fictional test item",
            choices: ["Alpha", "Beta"],
            diagram: "choices",
          },
        ],
      });
    if (name === "submit_lesson_quiz") {
      const { picks, attempt } = req.postDataJSON();
      expect(attempt).toBe(id);
      picked.push(picks);
      ledger.calls++;
      if (failure === "early" && ledger.calls === 1)
        return r.fulfill({ status: 503, json: { message: "No write" } });
      if (!ledger.commits) {
        ledger.best = picks[0] === 0 ? 100 : 0;
        ledger.commits++;
      }
      if (failure === "reply" && ledger.calls === 1)
        return r.fulfill({ status: 503, json: { message: "Lost response" } });
      return send(ledger.best / 100);
    }
    return r.fallback();
  });
  await page.goto(url);
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(page.getByText(/Best 0%/)).toBeVisible();
  await btn("Retake quiz").click();
  await btn("Alpha").click();
  await btn("Submit quiz").click();
  return { ledger, picked, btn };
}

test("An acknowledged quiz must never show the old best grade if the following read fails", async ({
  context,
  page,
}) => {
  const { ledger, btn } = await setup(context, page, "refresh");
  await expect(page.getByText("1 of 1 correct")).toBeVisible();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Progress saved. Retry to refresh your lessons" }),
  ).toBeVisible();
  await expect(page.getByText(/Best 0%/)).toHaveCount(0, { timeout: 1500 });
  await expect(page.getByText(/Best 100%/)).toBeVisible();
  await expect(page.getByText(/1 of 1 quizzes passed/)).toBeVisible();
  ledger.stale = false;
  await btn("Retry").click();
  await expect(
    page.getByText(/Progress saved. Retry to refresh your lessons/),
  ).toHaveCount(0);
  await expect(page.getByText(/Best 100%/)).toBeVisible();
  expect(ledger.calls).toBe(1);
});

for (const failure of ["early", "reply"] as const) {
  test(
    "Resubmission preserves identical answers after " +
      failure +
      " interruption",
    async ({ context, page }) => {
      const { btn, ledger, picked } = await setup(context, page, failure);
      await expect(
        page.getByRole("alert").filter({ hasText: "Could not save" }),
      ).toBeVisible();
      await expect(btn("Beta")).toBeDisabled({ timeout: 1500 });
      await btn("Submit quiz").click();
      await expect(page.getByText(/Best 100%/)).toBeVisible();
      expect(ledger.commits).toBe(1);
      expect(picked).toEqual([[0], [0]]);
    },
  );
}

test("Reload after an interrupted response recovers the committed result without another write", async ({
  context,
  page,
}) => {
  const { ledger } = await setup(context, page, "reply");
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not save" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Best 100%/)).toBeVisible();
  await expect(page.getByText(/Best 0%/)).toHaveCount(0);
  expect(ledger.calls).toBe(1);
  expect(ledger.commits).toBe(1);
});

test("Reload before an interrupted save commits lets the athlete re-answer without a phantom grade", async ({
  context,
  page,
}) => {
  const { ledger, btn } = await setup(context, page, "early");
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not save" }),
  ).toBeVisible();
  expect(ledger.commits).toBe(0);
  await page.reload();
  await expect(page.getByText(/Best 0%/)).toBeVisible();
  await expect(page.getByText(/Best 100%/)).toHaveCount(0);
  await btn("Retake quiz").click();
  await expect(btn("Submit quiz")).toBeDisabled();
  await btn("Alpha").click();
  await btn("Submit quiz").click();
  await expect(page.getByText(/Best 100%/)).toBeVisible();
  expect(ledger.calls).toBe(2);
  expect(ledger.commits).toBe(1);
});

test("A late sibling response cannot replace or flash a grade after a switch, reload and session timeout", async ({
  context,
  page,
}) => {
  const data = state(),
    sibling = uid(4);
  data.profiles.push(
    { ...data.profiles[0], id: sibling, nickname: "Second athlete" },
    {
      ...data.profiles[0],
      id: uid(9),
      owner_id: uid(10),
      nickname: "Outside family",
    },
  );
  await fixture(context, data, "parent", uid(2), true, true);
  let pause = false;
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered!: () => void;
  const pending = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let responded!: () => void;
  const done = new Promise<void>((resolve) => {
    responded = resolve;
  });
  await context.route("**/rest/v1/rpc/parent_iq_calendar", async (r) => {
    const { athlete } = r.request().postDataJSON();
    expect([profileId, sibling]).toContain(athlete);
    const delayed = pause && athlete === profileId;
    if (delayed) {
      entered();
      await held;
    }
    await r.fulfill({
      json: {
        monday: "2026-12-14",
        week: 1,
        lessons: [
          {
            id: uid(81),
            title: "Lesson 1",
            n: 1,
            watched: true,
            best: athlete === sibling ? 100 : 60,
            attempts: [],
          },
        ],
      },
    });
    if (delayed) responded();
  });
  await context.addInitScript(
    ({ first, second }) => {
      const check = () => {
        const picker = document.querySelector<HTMLSelectElement>(
          "#app-training-athlete",
        );
        if (!picker) return;
        const text = document.querySelector(".rf-progress")?.textContent || "";
        if (
          (picker.value === first && text.includes("Best grade 100%")) ||
          (picker.value === second && text.includes("Best grade 60%")) ||
          picker.textContent?.includes("Outside family")
        ) {
          sessionStorage.setItem("test.mixed-grades", "true");
        }
      };
      new MutationObserver(check).observe(document, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    },
    { first: profileId, second: sibling },
  );
  await page.goto(url);
  const picker = page.getByLabel("Switch athlete");
  await expect(page.getByText(/Best grade 60%/)).toBeVisible();
  await picker.selectOption(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  pause = true;
  await picker.selectOption(profileId);
  await pending;
  await expect(page.getByText(/Best grade/)).toHaveCount(0);
  await picker.selectOption(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  release();
  await done;
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(page.getByText(/Best grade 60%/)).toHaveCount(0);
  await page.reload();
  await expect(picker).toHaveValue(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  await context.route("**/auth/v1/token*", (r) =>
    r.fulfill({
      status: 400,
      json: { code: "refresh_token_not_found", message: "Session expired" },
    }),
  );
  await page.evaluate(() => {
    const key = "sb-separate-demo-auth-token";
    const old = JSON.parse(localStorage.getItem(key)!);
    old.expires_at = 1;
    localStorage.setItem(key, JSON.stringify(old));
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Sign in securely" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Best grade|Second athlete|Fictional Pilot/),
  ).toHaveCount(0);
  await page.evaluate(() =>
    sessionStorage.removeItem("repformed.test-session-seeded"),
  );
  await page.reload();
  await expect(picker).toHaveValue(profileId);
  await expect(page.getByText(/Best grade 60%/)).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem("test.mixed-grades")),
  ).toBeNull();
});
