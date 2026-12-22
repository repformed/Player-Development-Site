import { test, expect } from "@playwright/test";
import { fixture, state, uid, profileId } from "./workoutFixture";

test.beforeEach(async ({ context, baseURL }) => {
  if (new URL(baseURL!).hostname !== "127.0.0.1")
    throw Error("Local fixtures only");
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === new URL(baseURL!).origin
      ? r.continue()
      : r.abort(),
  );
});

const results = Array.from({ length: 8 }, (_, n) => ({
  profile_id: uid(40 + Math.floor(n / 2)),
  nickname: "Fictional " + Math.floor(n / 2),
  title: "Lesson " + (1 + (n % 2)),
  correct: 1 + Math.floor(n / 2) + (n % 2),
  total: 5,
  review: [],
  submitted_at: "2026-12-01T08:00:00Z",
}));

for (const outage of [false, true]) {
  test(
    "Owner sees all four athletes and best scores " +
      (outage ? "after retry" : "on first load"),
    async ({ context, page }) => {
      await fixture(context, state(), "owner");
      let reads = 0;
      await context.route("**/rest/v1/rpc/lesson_quiz_grades", async (r) => {
        reads++;
        if (outage && reads <= 4)
          return r.fulfill({
            status: 503,
            json: { message: "Fictional outage" },
          });
        await r.fulfill({ json: [...results, { ...results[7], correct: 1 }] });
      });
      await page.goto("./#workspace");
      if (outage)
        await page.getByRole("button", { name: "Retry grades" }).click();
      const report = page.getByRole("region", { name: "Athlete grades" });
      const rows = report.locator(".owner-grade-row");
      await expect(rows).toHaveCount(4);
      await expect(
        report.getByRole("status").filter({ hasText: "4 athletes" }),
      ).toBeVisible();
      await expect(report.locator("details .owner-grade-row")).toHaveCount(0);
      for (const [i, result] of results.entries()) {
        const athlete = rows.nth(Math.floor(i / 2));
        await expect(
          athlete.getByRole("heading", { name: result.nickname }),
        ).toBeVisible();
        const score = athlete.locator(".owner-grade-scores li").nth(i % 2);
        await expect(score).toBeVisible();
        await expect(score).toContainText(result.title);
        await expect(score).toContainText(result.correct * 20 + "%");
        await expect(score).toContainText(
          result.correct >= 4 ? "Passed" : "Retry needed",
        );
      }
      if (!outage) {
        await expect(rows.last()).toBeInViewport({ ratio: 1 });
      }
      expect(reads).toBe(outage ? 5 : 1);
    },
  );
}

test("Parent switches siblings during slow loads and reloads without mixing best scores", async ({
  context,
  page,
}) => {
  const b = state(),
    sibling = uid(4);
  b.profiles.push(
    { ...b.profiles[0], id: sibling, nickname: "Second player" },
    {
      ...b.profiles[0],
      id: uid(9),
      owner_id: uid(8),
      nickname: "Other family",
    },
  );
  await fixture(context, b, "parent", undefined, false, true);
  let slow = false;
  await context.route("**/rest/v1/rpc/parent_iq_calendar", async (r) => {
    const id = r.request().postDataJSON().athlete;
    expect([profileId, sibling]).toContain(id);
    if (slow && id === profileId)
      await new Promise((resolve) => setTimeout(resolve, 600));
    await r.fulfill({
      json: {
        monday: "2026-12-14",
        week: 1,
        lessons: [
          {
            id: uid(81),
            title: "Test lesson",
            n: 1,
            watched: true,
            best: id === profileId ? 60 : 100,
            attempts: [],
          },
        ],
      },
    });
  });
  await page.goto("./?source=app#workspace");
  const picker = page.getByLabel("Switch athlete");
  await expect(picker.locator("option")).toHaveCount(2);
  await expect(page.getByText(/Best grade 60%/)).toBeVisible();
  await picker.selectOption(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  slow = true;
  const read = page.waitForRequest(
    (r) =>
      r.url().endsWith("/parent_iq_calendar") &&
      r.postDataJSON().athlete === profileId,
  );
  await picker.selectOption(profileId);
  await read;
  await expect(page.getByText(/Best grade 100%/)).toHaveCount(0);
  await picker.selectOption(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  await page.waitForTimeout(750);
  await expect(page.getByText(/Best grade 60%/)).toHaveCount(0);
  await page.reload();
  await expect(picker).toHaveValue(sibling);
  await expect(page.getByText(/Best grade 100%/)).toBeVisible();
  await expect(page.getByText(/Best grade 60%|Other family/)).toHaveCount(0);
});

test("Owner can search the whole roster and open older grades by keyboard without another request", async ({
  context,
  page,
}) => {
  await fixture(context, state(), "owner");
  const data = Array.from({ length: 36 }, (_, i) => ({
    ...results[0],
    profile_id: uid(100 + Math.floor(i / 3)),
    nickname: "Runner " + String(Math.floor(i / 3) + 1).padStart(2, "0"),
    resource_id: uid(600 + (i % 3)),
    ordinal: 1 + (i % 3),
    title: ["Footwork", "Alignment", "Pursuit"][i % 3],
    correct: 3 + (i % 3),
  }));
  let reads = 0;
  await context.route("**/rest/v1/rpc/lesson_quiz_grades", (r) => {
    reads++;
    expect(r.request().postDataJSON()).toEqual({ athlete: null, lesson: null });
    return r.fulfill({ json: data });
  });
  await page.goto("./?source=app#workspace");
  const report = page.getByRole("region", { name: "Athlete grades" });
  const groups = report.locator(".owner-grade-row");
  await expect(groups).toHaveCount(8);
  await expect(report).toContainText("8 of 12 athletes");
  await expect(groups.first()).not.toContainText("Footwork");
  const more = report.getByRole("button", {
    name: "Show all 3 grades for Runner 01",
  });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(groups.first()).toContainText("Footwork");
  await expect(groups.nth(1)).not.toContainText("Footwork");
  await expect(
    report.getByRole("button", { name: "Show fewer grades for Runner 01" }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Space");
  await expect(groups.first()).not.toContainText("Footwork");
  await report.getByRole("button", { name: "Show more athletes" }).click();
  await expect(groups).toHaveCount(12);
  await report.getByRole("button", { name: "Show fewer athletes" }).click();
  await expect(groups).toHaveCount(8);
  const search = report.getByRole("searchbox", {
    name: "Find athlete or lesson",
  });
  await search.fill("runner 12");
  await expect(groups).toHaveCount(1);
  await expect(groups.first()).toContainText("Runner 12");
  await search.fill("footWORK");
  await expect(groups).toHaveCount(8);
  await expect(groups.first()).toContainText("Footwork");
  await expect(groups.first()).not.toContainText("Pursuit");
  await search.fill("no such athlete");
  await expect(groups).toHaveCount(0);
  await expect(report).toContainText("No matching grades.");
  await search.clear();
  await expect(groups).toHaveCount(8);
  expect(reads).toBe(1);
});

test("Identical nicknames remain separate and long lessons reflow on a narrow phone", async ({
  context,
  page,
}) => {
  await fixture(context, state(), "owner");
  await page.setViewportSize({ width: 320, height: 568 });
  await context.route("**/rest/v1/rpc/lesson_quiz_grades", (r) =>
    r.fulfill({
      json: results.map((result, i) => ({
        ...result,
        nickname:
          i < 4
            ? "Same name"
            : "VeryLongUnbrokenFictionalAthleteNameForLayoutChecks",
        resource_id: uid(60 + (i % 2)),
        ordinal: 1 + (i % 2),
        title: "ReadingSpaceWithNoWordBreaks",
      })),
    }),
  );
  await page.goto("./?source=app#workspace");
  const report = page.getByRole("region", { name: "Athlete grades" });
  const groups = report.locator(".owner-grade-row");
  await expect(groups).toHaveCount(4);
  const same = groups.filter({ hasText: "Same name" });
  await expect(same).toHaveCount(2);
  await expect(same.first().locator("b").first()).toHaveText("20%");
  await expect(same.last().locator("b").first()).toHaveText("40%");
  await expect(report.locator(".owner-grade-scores li")).toHaveCount(8);
  expect(
    await report.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  expect(
    await report
      .locator(".owner-grade-row :is(h3,b,small), .owner-grade-columns span")
      .evaluateAll((els) =>
        els.every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
  ).toBe(true);
});

for (const [role, heading] of [
  ["manager", "Athletes."],
  ["coach", "Your athletes."],
  ["parent", "Athlete progress"],
  ["athlete", "Today’s training."],
]) {
  test(
    role + " does not request or render the owner grade report",
    async ({ context, page }) => {
      await fixture(context, state(), role);
      let calls = 0;
      await context.route("**/rest/v1/rpc/lesson_quiz_grades", (r) => {
        calls++;
        return r.fulfill({ json: results });
      });
      await page.goto("./?source=app#workspace");
      await expect(
        page.getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Athlete grades" }),
      ).toHaveCount(0);
      await expect(page.locator(".owner-grade-row")).toHaveCount(0);
      expect(calls).toBe(0);
    },
  );
}

test("The app shows all eight grades and statuses above the navigation on a short phone", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await fixture(context, state(), "owner");
  const names = ["Fictional Pilot", "Other Family", "Other Sibling", "Sibling"];
  await context.route("**/rest/v1/rpc/lesson_quiz_grades", (r) =>
    r.fulfill({
      json: results.map((row, i) => ({
        ...row,
        nickname: names[Math.floor(i / 2)],
        title: "Reading space",
        resource_id: uid(50 + (i % 2)),
        ordinal: 1 + (i % 2),
      })),
    }),
  );
  await page.goto("./?source=app#workspace");
  const report = page.getByRole("region", { name: "Athlete grades" });
  await expect(report.locator(".owner-grade-row")).toHaveCount(4);
  await expect(report.locator(".owner-grade-columns")).toContainText(
    "Lesson 2: Reading space",
  );
  const cells = report.locator(".owner-grade-scores :is(b,small)");
  await expect(cells).toHaveCount(16);
  await expect
    .poll(() =>
      cells.evaluateAll((elements) =>
        elements.every((el) => {
          const box = el.getBoundingClientRect();
          return (
            box.bottom <= innerHeight &&
            el.contains(
              document.elementFromPoint(box.x + box.width / 2, box.bottom - 1),
            )
          );
        }),
      ),
    )
    .toBe(true);
});

test("Short browser view shows all four results before search even with wrapped lesson titles", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await fixture(context, state(), "owner");
  let reads = 0;
  await context.route("**/rest/v1/rpc/lesson_quiz_grades", (r) => {
    reads++;
    return r.fulfill({
      json: results.map((row, i) => ({
        ...row,
        title:
          "Repformed Football IQ | " +
          (i % 2 ? "Lesson 2: Stage Leverage" : "Lesson 1: Stage Footwork"),
      })),
    });
  });
  await page.goto("./#workspace");
  const report = page.getByRole("region", { name: "Athlete grades" });
  await expect(report.locator(".owner-grade-row")).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  const cells = report.locator(".owner-grade-scores :is(b,small)");
  await expect(cells).toHaveCount(16);
  await expect
    .poll(() =>
      cells.evaluateAll((els) =>
        els.every((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.top >= 0 &&
            b.bottom <= innerHeight &&
            el.contains(
              document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
            )
          );
        }),
      ),
    )
    .toBe(true);
  const search = report.getByRole("searchbox");
  await search.fill("Fictional 3");
  await expect(report.locator(".owner-grade-row")).toHaveCount(1);
  await expect(search).toBeFocused();
  await search.clear();
  await expect(report.locator(".owner-grade-row")).toHaveCount(4);
  expect(reads).toBe(1);
});

test("An open owner report picks up retakes, clears revoked data and recovers without reloading", async ({
  page, context,
}) => {
  await fixture(context, state(), "owner");
  let reads = 0;
  await context.route("**/rest/v1/rpc/lesson_quiz_grades", async route => {
    reads++;
    if (reads === 3)
      return route.fulfill({status:403, json:{message:"Fictional revoked access"}});
    return route.fulfill({json:reads === 1 ? results : [...results, {...results[0], correct:5}]});
  });
  await page.clock.install();
  await page.goto("./#workspace");
  const report = page.getByRole("region", {name:"Athlete grades"});
  const scores = report.locator(".owner-grade-scores li");
  await expect(scores).toHaveCount(8);
  await expect(scores.first().locator("b")).toHaveText("20%");
  const filter = report.getByRole("searchbox");
  await filter.fill("Fictional 0");
  await expect(scores).toHaveCount(2);
  await page.clock.fastForward(31000);
  await expect(scores.first().locator("b")).toHaveText("100%");
  await expect(filter).toHaveValue("Fictional 0");
  await filter.fill("");
  await expect(scores).toHaveCount(8);
  await page.clock.fastForward(31000);
  await expect(report.getByRole("alert")).toContainText("Results could not be loaded");
  await expect(scores).toHaveCount(0);
  await page.clock.fastForward(31000);
  await expect(scores).toHaveCount(8);
  await expect(scores.first().locator("b")).toHaveText("100%");
  expect(reads).toBe(4);
});

for (const phase of ["initial load", "automatic refresh"]) {
  test("Owner grades recover from a stalled " + phase + " without reloading", async ({page,context}) => {
    await fixture(context, state(), "owner");
    const blocked = phase === "initial load" ? 1 : 2;
    let reads = 0, documents = 0;
    let release!: () => void;
    const stall = new Promise<void>(resolve => { release = resolve; });
    page.on("request", request => { if(request.resourceType()==="document") documents++; });
    await context.route("**/rest/v1/rpc/lesson_quiz_grades", async route => {
      const attempt = ++reads;
      if (attempt === blocked) await stall;
      await route.fulfill({json:attempt > blocked ? [...results,{...results[0],correct:5}] : results});
    });
    await page.clock.install();
    const report = page.getByRole("region", { name:"Athlete grades" });
    const scores = report.locator(".owner-grade-scores li");
    try {
      await page.goto("./#workspace");
      if (blocked===2) {
        await expect(scores).toHaveCount(8);
        await page.clock.fastForward(31000);
      }
      await expect.poll(()=>reads).toBe(blocked);
      await page.clock.fastForward(12500);
      await expect(report.getByRole("alert")).toContainText("too long");
      await expect(scores).toHaveCount(0);
      const retry=report.getByRole("button",{name:"Retry grades"});
      await expect(retry).toBeVisible();
      if (blocked===1) await retry.click();
      else await page.evaluate(()=>window.dispatchEvent(new Event("online")));
      await expect(report.locator(".owner-grade-row")).toHaveCount(4);
      await expect(scores).toHaveCount(8);
      await expect(scores.first().locator("b")).toHaveText("100%");
      release();
      await page.clock.runFor(500);
      await expect(scores.first().locator("b")).toHaveText("100%");
      expect(reads).toBe(blocked+1);
      expect(documents).toBe(1);
    } finally {
      release();
    }
  });
}

for (const changed of [false, true]) {
  test("Owner grade pages " + (changed ? "retry a changing roster" : "include lower scores beyond the first response"), async ({ context, page }) => {
    await fixture(context, state(), "owner");
    // The server returns high scores first. A capped response can hide an
    // entire athlete and all of the attempts that still need coaching.
    const sorted = [...results].sort((a, b) => b.correct - a.correct);
    let changeOnce = changed;
    const offsets: number[] = [];
    await context.route("**/rest/v1/rpc/lesson_quiz_grades*", async route => {
      const request = route.request();
      const start = Number(new URL(request.url()).searchParams.get("offset"));
      offsets.push(start);
      const count = start && changeOnce ? 9 : sorted.length;
      if (start) changeOnce = false;
      const rows = sorted.slice(start, start + 3);
      const headers: Record<string, string> = {};
      if (request.headers().prefer?.includes("count=exact")) {
        headers["access-control-expose-headers"] = "Content-Range";
        headers["content-range"] = start + "-" + (start + rows.length - 1) + "/" + count;
      }
      await route.fulfill({ status: 206, headers, json: rows });
    });
    await page.goto("./#workspace");
    const report = page.getByRole("region", { name: "Athlete grades" });
    const rows = report.locator(".owner-grade-row");
    if (changed) {
      const retry = report.getByRole("button", { name: "Retry grades" });
      await expect(retry).toBeVisible();
      await expect(rows).toHaveCount(0);
      await retry.click();
    }
    await expect(rows).toHaveCount(4);
    await expect(rows.locator(".owner-grade-scores li")).toHaveCount(8);
    await expect(rows.first()).toContainText("20%");
    expect(offsets).toEqual(changed ? [0, 3, 0, 3, 6] : [0, 3, 6]);
  });
}
