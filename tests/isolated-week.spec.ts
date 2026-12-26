import { test, expect, type Page } from "@playwright/test";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fixture, state, uid, profileId } from "./workoutFixture";
const sql = (name: string) => readFileSync("backend/" + name, "utf8");
test("four athlete submissions, two households, owner first load, retry and weekly unlocks", async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(240000);
  if (new URL(baseURL!).hostname !== "127.0.0.1") throw Error("Loopback only");
  const db = new PGlite();
  const data = state();
  const other = uid(4),
    outside = uid(5),
    fourth = uid(6);
  const people = [
    data.profiles[0],
    { ...data.profiles[0], id: other, nickname: "Sibling" },
    {
      ...data.profiles[0],
      id: outside,
      owner_id: uid(9),
      nickname: "Other Family",
    },
    {
      ...data.profiles[0],
      id: fourth,
      owner_id: uid(9),
      nickname: "Other Sibling",
    },
  ];
  data.profiles = people;
  data.resources = data.resources.slice(0, 4);
  for (const [i, r] of data.resources.entries()) {
    r.content.title =
      "Repformed Football IQ | Lesson " + (i + 1) + ": Fictional";
    r.asset_type = "video/webm";
    r.asset_name = "fictional-video.webm";
  }
  const tabs: Page[] = [];
  try {
    await db.exec(`
 CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
 CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT current_setting('fixture.actor')::uuid $$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz,email text);
 CREATE TABLE player_profiles(id uuid PRIMARY KEY, owner_id uuid, nickname text, age_group text, guardian_confirmed boolean default false, created_at timestamptz DEFAULT now()-interval '9 days');
 CREATE TABLE showcase_profiles(id uuid PRIMARY KEY,owner_id uuid);
 CREATE TABLE delivery_client_settings(client_id uuid,state text);
 CREATE TABLE delivery_athlete_settings(profile_id uuid,state text,package_id uuid);
 CREATE TABLE delivery_packages(id uuid PRIMARY KEY,title text);
 CREATE TABLE training_resources(id uuid PRIMARY KEY,status text,review_stage text,visibility text,content jsonb,asset_path text);
 CREATE TABLE lesson_quiz_drafts(resource_id uuid PRIMARY KEY,football_iq boolean);
 CREATE TABLE family_minor_profiles(profile_id uuid);
 CREATE TABLE profile_settings(under18_enabled boolean,child_self_access_enabled boolean);
 INSERT INTO profile_settings VALUES(false,false);
 CREATE TABLE guardian_access_reviews(profile_id uuid);
 CREATE TABLE family_athlete_links(profile_id uuid,athlete_user_id uuid,revoked_at timestamptz);
 INSERT INTO family_athlete_links VALUES ('${profileId}','${uid(88)}',null);
 CREATE TABLE account_closures(user_id uuid,state text);
 CREATE TABLE account_roles(user_id uuid, role text);
 INSERT INTO account_roles VALUES ('${uid(1)}','owner'),
 ('${uid(2)}','parent'),('${uid(9)}','parent'),('${uid(88)}','athlete'),
 ('${uid(89)}','athlete'),('${uid(90)}','athlete'),('${uid(91)}','athlete');
 CREATE TABLE public.athlete_service_coaches(profile_id uuid,coach_id uuid);
 CREATE TABLE public.member_accounts(user_id uuid,account_type text);
 CREATE TABLE public.guardian_managed_athletes(user_id uuid);
 INSERT INTO account_roles VALUES ('${uid(41)}','manager'),('${uid(42)}','coach'),('${uid(43)}','coach'),('${uid(44)}','manager');
 INSERT INTO auth.users SELECT user_id,now(),user_id::text||'@example.invalid' FROM account_roles;
 UPDATE auth.users SET email_confirmed_at=null WHERE id='${uid(44)}';
 INSERT INTO public.member_accounts SELECT user_id,role FROM account_roles;
 INSERT INTO public.athlete_service_coaches VALUES ('${profileId}','${uid(42)}');
  INSERT INTO delivery_client_settings VALUES ('${uid(2)}','active'),('${uid(9)}','active');
 `);
    // Exercise the project's actual family viewer and account closure rules.
    for (const [file, marker] of [
      [
        "003-account-levels.sql",
        "create function public.current_account_role(",
      ],
      ["004-family-athletes.sql", "create function public.child_access_ready("],
      [
        "010-account-invitations-and-closure.sql",
        "create function public.account_is_closing(",
      ],
      [
        "010-account-invitations-and-closure.sql",
        "create or replace function public.can_view_athlete(",
      ],
      [
        "016-delivery-monitoring-and-inbox.sql",
        "create function public.delivery_recipient(",
      ],
      [
        "017-staff-operational-notifications.sql",
        "create function public.operational_staff_eligible(",
      ],
    ]) {
      const source = sql(file);
      const from = source.indexOf(marker);
      const until = source.indexOf("$$;", from);
      expect(from).toBeGreaterThan(-1);
      expect(until).toBeGreaterThan(from);
      await db.exec(source.slice(from, until + 3));
    }
    // Parent control and media signing remain simulated.
    await db.exec(`CREATE FUNCTION public.family_profile_state(a uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT jsonb_build_object('can_record',public.can_view_athlete(a)) $$;`);
    const q = sql("020-lesson-quiz-attempts.sql"),
      v = sql("021-lesson-quiz-progress.sql");
    await db.exec(
      q.slice(0, q.indexOf("create function public.release_lesson_quiz")),
    );
    await db.exec(sql("review/030-paid-iq-progression-staging.sql"));
    await db.exec(sql("review/paid-iq-access.sql"));
    await db.exec(`CREATE FUNCTION public.profile_lesson_quizzes(athlete uuid) RETURNS TABLE(resource_id uuid) LANGUAGE sql STABLE AS $$ SELECT * FROM paid_iq_staging.available(athlete) $$;
 CREATE FUNCTION public.package_iq_lessons(athlete uuid) RETURNS SETOF public.training_resources LANGUAGE sql STABLE AS $$ SELECT r.* FROM paid_iq_staging.available(athlete) s JOIN public.training_resources r ON r.id=s.resource_id $$;`);
    await db.exec(
      q.slice(
        q.indexOf("create function public.start_lesson_quiz"),
        q.indexOf("create function public.lesson_quiz_grades"),
      ),
    );
    await db.exec(
      v.slice(0, v.indexOf("create function public.lesson_quiz_roster")),
    );
    // Load the same three protected procedures as the fictional stage.
    const procedures = sql("review/fictional-athlete-writes.sql")
      .split("-- Isolated test definitions begin")[1]
      .split("-- Isolated test definitions end")[0];
    await db.exec(procedures);
    await db.exec(sql("024-owner-showcase-grades.sql"));
    await db.exec(sql("review/paid-iq-calendar.sql"));
    await db.exec(sql("review/paid-iq-rewatch.sql"));
    // Disposable DB adapter. The invoker-only helper and the underlying
    // linked-athlete procedure are both checked in the same transaction.
    await db.exec(`create function public.fixture_paid_finish(athlete uuid,lesson uuid)
      returns void language sql security definer set search_path='' as $$
        select paid_iq_staging.rewatch(athlete,lesson)
      $$;
      revoke all on function public.fixture_paid_finish(uuid,uuid) from public,anon;
      grant execute on function public.fixture_paid_finish(uuid,uuid) to authenticated;`);
    await db.exec(sql("review/paid-iq-grade-identity.sql"));
    await db.exec(`CREATE FUNCTION public.parent_iq_calendar(athlete uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT paid_iq_staging.parent_calendar(athlete) $$;
    CREATE FUNCTION public.athlete_iq_progress(athlete uuid) RETURNS TABLE(resource_id uuid,watched boolean,best_percent numeric,ordinal integer)
    LANGUAGE sql STABLE AS $$ SELECT p.resource_id,p.watched,p.best_percent,p.n FROM paid_iq_staging.progress(athlete) p $$;`);
    const tiers = [
      "foundation",
      "fundamentals",
      "position-development",
      "elite-coaching",
    ];
    for (const [index, a] of people.entries()) {
      const packageId = uid(301 + index);
      await db.query("insert into delivery_packages values($1,$2)", [
        packageId,
        "Fictional tier " + index,
      ]);
      await db.query(
        "insert into paid_iq_staging.package_tiers values($1,$2)",
        [packageId, tiers[index]],
      );
      await db.query(
        "insert into player_profiles(id,owner_id,nickname,age_group) values($1,$2,$3,'18+')",
        [a.id, a.owner_id, a.nickname],
      );
      // Paid athletes must not inherit the complimentary showcase exception.
      await db.query(
        "insert into delivery_athlete_settings values($1,'active',$2)",
        [a.id, packageId],
      );
      await db.query(
        "insert into paid_iq_staging.enrollments values($1,$2,'active',now()-interval '9 days',now()-interval '9 days',now()+interval '21 days')",
        [a.id, tiers[index]],
      );
    }
    const questions = JSON.stringify(
      Array.from({ length: 5 }, (_, i) => ({
        prompt: "Fictional " + i,
        diagram: "choices",
        choices: ["Alpha", "Beta"],
        answer: 0,
      })),
    );
    for (const [i, row] of data.resources.entries()) {
      await db.query(
        "insert into training_resources values($1,'published','approved','member_only',$2::jsonb,$3)",
        [row.id, JSON.stringify(row.content), row.asset_path],
      );
      await db.query("insert into lesson_quiz_drafts values($1,true)", [
        row.id,
      ]);
      await db.query(
        "insert into lesson_quiz_releases values($1,1,$2::jsonb)",
        [row.id, questions],
      );
      await db.query("insert into paid_iq_staging.curriculum values($1,$2)", [
        i + 1,
        row.id,
      ]);
    }
    await db.transaction(async (tx) => {
      await tx.query("select set_config('fixture.actor',$1,true)", [uid(2)]);
      expect(
        (await tx.query("select public.parent_iq_calendar($1) v", [outside]))
          .rows,
      ).toEqual([{ v: null }]);
      expect(
        (
          await tx.query("select * from public.athlete_iq_progress($1)", [
            outside,
          ])
        ).rows,
      ).toEqual([]);
      await tx.query("select set_config('fixture.actor',$1,true)", [uid(88)]);
      expect(
        (await tx.query("select public.parent_iq_calendar($1) v", [profileId]))
          .rows,
      ).toEqual([{ v: null }]);
      expect(
        (
          await tx.query("select * from public.athlete_iq_progress($1)", [
            other,
          ])
        ).rows,
      ).toEqual([]);
    });
    await db.transaction(async (tx) => {
      await tx.query("select set_config('fixture.actor',$1,true)", [uid(88)]);
      const count = async () =>
        (
          await tx.query("select * from public.package_iq_lessons($1)", [
            profileId,
          ])
        ).rows.length;
      expect(await count()).toBe(2);
      await tx.query("update family_athlete_links set revoked_at=now()");
      expect(await count()).toBe(0);
      await tx.query("update family_athlete_links set revoked_at=null");
      for (const who of [uid(88), uid(2)]) {
        await tx.query("insert into account_closures values($1,'cleaning')", [
          who,
        ]);
        expect(await count()).toBe(0);
        await tx.query("delete from account_closures where user_id=$1", [who]);
      }
      expect(await count()).toBe(2);
      await tx.query("select set_config('fixture.actor',$1,true)", [uid(9)]);
      expect(await count()).toBe(0);
      expect(
        (
          await tx.query("select * from public.lesson_quiz_grades($1,null)", [
            other,
          ])
        ).rows,
      ).toEqual([]);
    });
    // No current attempts are seeded. Every one must originate in an athlete tab.
    expect(
      (await db.query("select id from lesson_quiz_attempts")).rows,
    ).toEqual([]);
    const ledger = { saves: 0, videos: 0, ownerReads: 0 };
    const submitted = new Map<string, { attempt: string; picks: number[] }[]>();
    const athleteTabs: Page[] = [];
    const initial = [
      [80, 100],
      [20, 40],
      [40, 60],
      [60, 80],
    ];
    const final = [
      [80, 100],
      [100, 80],
      [80, 80],
      [100, 80],
    ];
    async function open(role: string, id: string, targetId = profileId) {
      const context = await browser.newContext({
        baseURL,
        viewport: info.project.use.viewport,
        isMobile: info.project.name !== "desktop",
        hasTouch: info.project.name !== "desktop",
        serviceWorkers: "block",
        reducedMotion: "reduce",
      });
      await context.route("**/*", (r) =>
        new URL(r.request().url()).origin === new URL(baseURL!).origin
          ? r.continue()
          : r.abort(),
      );
      await fixture(
        context,
        data,
        role,
        id,
        true,
        role === "athlete" ? targetId : role === "parent",
      );
      await context.route("**/storage/v1/object/sign/**", async (r) => {
        if (r.request().method() === "POST")
          return r.fulfill({
            json: {
              signedURL:
                "/object/sign/training-media/fictional-video.webm?token=fictional",
            },
          });
        return r.fulfill({
          path: "tests/fixtures/fictional-video.webm",
          contentType: "video/webm",
        });
      });
      await context.route("**/rest/v1/rpc/*", async (r) => {
        const req = r.request();
        const name = req.url().split("/").pop()!;
        const body = req.postData() ? req.postDataJSON() : {};
        const actor = body?.athlete,
          lesson = body?.lesson;
        const names = [
          "package_iq_lessons",
          "profile_lesson_quizzes",
          "athlete_iq_progress",
          "lesson_quiz_grades",
          "parent_iq_calendar",
          "finish_lesson_video",
          "start_lesson_quiz",
          "submit_lesson_quiz",
        ];
        if (name === "showcase_week_one") return r.fulfill({ json: [] });
        if (name === "athlete_has_recording") return r.fulfill({ json: false });
        if (!names.includes(name)) return r.fallback();
        if (name === "lesson_quiz_grades") {
          expect(role).toBe("owner");
          expect(body).toEqual({ athlete: null, lesson: null });
          ledger.ownerReads++;
        }
        if (name === "submit_lesson_quiz") {
          expect(role).toBe("athlete");
          const calls = submitted.get(id) ?? [];
          calls.push({ attempt: body.attempt, picks: body.picks });
          submitted.set(id, calls);
          // A second failure occurs before the first sibling's write.
          if (id === uid(89) && calls.length === 1)
            return r.fulfill({
              status: 503,
              json: { message: "Fictional interrupted request before commit" },
            });
        }
        const response = await db.transaction(async (tx) => {
          await tx.query("select set_config('fixture.actor',$1,true)", [id]);
          const get = async (q: string, args: unknown[]) =>
            (await tx.query<Record<string, unknown>>(q, args)).rows;
          if (name === "package_iq_lessons") {
            const rows = await get(
              "select * from public.package_iq_lessons($1)",
              [actor],
            );
            return data.resources.filter((d) =>
              rows.some((x) => x.id === d.id),
            );
          }
          if (name === "lesson_quiz_grades")
            return get("select * from paid_iq_staging.grades($1,$2)", [
              actor,
              lesson,
            ]);
          if (name === "parent_iq_calendar")
            return (
              await get("select public.parent_iq_calendar($1) v", [actor])
            )[0].v;
          if (
            [
              "finish_lesson_video",
              "start_lesson_quiz",
              "submit_lesson_quiz",
            ].includes(name)
          )
            await tx.query("set local role authenticated");
          if (name === "finish_lesson_video")
            return get("select public.fixture_paid_finish($1,$2)", [
              actor,
              lesson,
            ]);
          if (name === "start_lesson_quiz")
            return (
              await get("select public.start_lesson_quiz($1,$2) v", [
                actor,
                lesson,
              ])
            )[0].v;
          if (name === "submit_lesson_quiz")
            return (
              await get("select public.submit_lesson_quiz($1,$2::jsonb) v", [
                body.attempt,
                JSON.stringify(body.picks),
              ])
            )[0].v;
          return get("select * from public." + name + "($1)", [actor]);
        });
        if (
          (name === "submit_lesson_quiz" && ++ledger.saves === 1) ||
          (name === "finish_lesson_video" && ++ledger.videos === 1)
        )
          return r.fulfill({
            status: 503,
            json: { message: "Fictional lost response after commit" },
          });
        if (name === "finish_lesson_video") return r.fulfill({ status: 204 });
        return r.fulfill({ json: response });
      });
      const page = await context.newPage();
      if (role === "owner") {
        // Keep background reads deterministic while the athlete tabs submit.
        const now = Date.now();
        await page.clock.install({ time: now });
        await page.clock.pauseAt(now + 1000);
      }
      page.setDefaultTimeout(12000);
      tabs.push(page);
      await page.goto("./?source=app#workspace");
      return page;
    }
    // A previous activation recorded this exact resource. The first watch
    // of this enrollment must survive a response lost after the write.
    await db.query(
      "insert into lesson_video_completions values($1,$2,now()-interval '30 days')",
      [profileId,data.resources[0].id],
    );
    const page = await open("athlete", uid(88));
    athleteTabs.push(page);
    const lessons = page.getByRole("region", { name: "Lessons", exact: true });
    const a = lessons
      .locator("details")
      .filter({ hasText: "Lesson 1:" })
      .first();
    const b = lessons
      .locator("details")
      .filter({ hasText: "Lesson 2:" })
      .first();
    await expect(lessons.getByText("Football IQ · Week 1")).toBeVisible();
    await a.locator("summary").first().click();
    await expect(a).toContainText("Video to watch");
    await a.locator("video").press("Space");
    await a.getByRole("button", { name: "Retry saving video" }).click();
    await expect(a).toContainText("Video watched");
    async function attempt(
      card: typeof a,
      correct: number,
      retake = false,
      lost = false,
    ) {
      await card
        .getByRole("button", {
          name: retake ? "Retake quiz" : "Take quiz",
          exact: true,
        })
        .click();
      for (let i = 0; i < 5; i++) {
        await card
          .getByRole("button", {
            name: i < correct ? "Alpha" : "Beta",
            exact: true,
          })
          .click();
        await card
          .getByRole("button", {
            name: i < 4 ? "Next" : "Submit quiz",
            exact: true,
          })
          .click();
      }
      if (lost) {
        await expect(card.getByRole("alert")).toContainText("Could not save");
        await card.getByRole("button", { name: "Submit quiz" }).click();
      }
    }
    await attempt(a, 4, false, true);
    await expect(a).toContainText("Best 80%");
    const sampleAttemptId = (
      await db.query<{ id: string }>(
        "select id from lesson_quiz_attempts where submitted_at is not null",
      )
    ).rows[0].id;
    for (const actor of [1, 2, 9, 89, 90, 91]) {
      await expect(db.transaction(async tx => {
        await tx.query("select set_config('fixture.actor',$1,true)", [uid(actor)]);
        await tx.query("set local role authenticated");
        await tx.query("select public.fixture_paid_finish($1,$2)", [profileId,data.resources[0].id]);
      })).rejects.toThrow(/Linked athlete required|Lesson unavailable/);
    }
    const rejectWrites = async (actor: string, revoked = false) => {
      for (const [query, params] of [
        [
          "select public.finish_lesson_video($1,$2)",
          [profileId, data.resources[0].id],
        ],
        [
          "select public.start_lesson_quiz($1,$2)",
          [profileId, data.resources[0].id],
        ],
        ["select public.submit_lesson_quiz($1,'[]'::jsonb)", [sampleAttemptId]],
      ] as const) {
        await expect(
          db.transaction(async (tx) => {
            await tx.query("select set_config('fixture.actor',$1,true)", [
              actor,
            ]);
            if (revoked)
              await tx.query(
                "update family_athlete_links set revoked_at=now() where profile_id=$1",
                [profileId],
              );
            await tx.query("set local role authenticated");
            await tx.query(query, [...params]);
          }),
        ).rejects.toThrow("Linked athlete required");
      }
    };
    for (const caller of [1, 2, 9, 89, 90, 91]) await rejectWrites(uid(caller));
    await rejectWrites(uid(88), true);

    await attempt(a, 1, true);
    await expect(a.getByText("1 of 5 correct")).toBeVisible();
    await expect(a).toContainText("Best 80%");
    await b.locator("summary").first().click();
    await attempt(b, 3);
    await expect(b).toContainText("Best 60%");
    await expect(lessons).toContainText("Week 1");
    // Keep all four athlete sessions open against the same fictional database.
    for (const [idx, person] of people.slice(1).entries()) {
      const actor = uid(89 + idx);
      await db.query("insert into family_athlete_links values ($1,$2,null)", [
        person.id,
        actor,
      ]);
      await db.transaction(async (tx) => {
        await tx.query("select set_config('fixture.actor',$1,true)", [actor]);
        for (const p of people) {
          const available = (
            await tx.query("select * from public.athlete_iq_progress($1)", [
              p.id,
            ])
          ).rows;
          expect(available.length).toBe(p.id === person.id ? 2 : 0);
        }
      });
      const separate = await open("athlete", actor, person.id);
      const content = separate.getByRole("region", {
        name: "Lessons",
        exact: true,
      });
      athleteTabs.push(separate);
      await expect(content).toContainText("0 of 2 quizzes passed");
      await expect(content).not.toContainText("Best ");
      for (const [n, percent] of initial[idx + 1].entries()) {
        const card = content
          .locator("details")
          .filter({ hasText: "Lesson " + (n + 1) + ":" })
          .first();
        await card.locator("summary").first().click();
        await attempt(card, percent / 20, false, idx === 0 && n === 0);
        await expect(card).toContainText("Best " + percent + "%");
      }
      await separate.reload();
      await expect(content).toContainText("Week 1");
      await expect(content).not.toContainText("Lesson 3:");
      for (const [n, percent] of initial[idx + 1].entries()) {
        await expect(content.locator("summary").nth(n)).toContainText(
          "Best " + percent + "%",
        );
      }
    }
    for (const id of [uid(88), uid(89)]) {
      const calls = submitted.get(id)!;
      expect(calls[0]).toEqual(calls[1]);
      expect(calls[0].picks).toHaveLength(5);
    }
    const parent = await open("parent", uid(2));
    const picker = parent.getByLabel("Switch athlete");
    await expect(picker.locator("option")).toHaveCount(2);
    await expect(
      parent.getByText(/Video completed.*Best grade 80%/),
    ).toBeVisible();
    await picker.selectOption(other);
    await expect(parent.getByText(/Best grade 20%/)).toBeVisible();
    await parent.reload();
    await expect(picker).toHaveValue(other);
    await expect(parent.getByText(/Best grade 80%|Other Family/)).toHaveCount(
      0,
    );
    await attempt(b, 5, true);
    await expect(lessons).toContainText("Week 2");
    await expect(
      lessons.locator("summary").filter({ hasText: "Lesson 3:" }),
    ).toBeVisible();
    await expect(
      lessons.locator("summary").filter({ hasText: "Lesson 4:" }),
    ).toBeVisible();
    const confirmation = lessons.getByText(
      "Quiz saved. 5 of 5 correct. Week 2 is now open.",
    );
    await expect(confirmation).toBeVisible();
    await expect(confirmation).toBeFocused();
    await expect(confirmation).toBeInViewport();
    await expect(lessons).toContainText("0 of 2 quizzes passed");
    await page.reload();
    await expect(lessons).toContainText("Week 2");
    await expect(confirmation).toHaveCount(0);
    await picker.selectOption(profileId);
    await expect(
      parent.getByRole("region", { name: "Week 2", exact: true }),
    ).toBeVisible();
    const history = parent.getByText("Earlier weeks (1)", { exact: true });
    await expect(history).toBeVisible();
    await expect(parent.getByText(/Best grade 100%/)).toBeHidden();
    await history.focus();
    await parent.keyboard.press("Enter");
    await expect(parent.getByText(/Best grade 100%/)).toBeVisible();
    // Household B is a separate session against the same live in-memory state.
    const familyB = await open("parent", uid(9));
    const switchB = familyB.getByLabel("Switch athlete");
    await expect(switchB.locator("option")).toHaveCount(2);
    expect(
      await switchB
        .locator("option")
        .evaluateAll((rows) =>
          rows.map((r) => (r as HTMLOptionElement).value).sort(),
        ),
    ).toEqual([outside, fourth]);
    await switchB.selectOption(fourth);
    await expect(familyB.getByText(/Best grade 80%/)).toBeVisible();
    await familyB.reload();
    await expect(switchB).toHaveValue(fourth);
    await expect(familyB.getByText(/Best grade 80%/)).toBeVisible();
    await switchB.selectOption(outside);
    await expect(familyB.getByText(/Best grade 40%/)).toBeVisible();
    await expect(
      familyB.getByText(/Best grade 80%|Best grade 100%|Fictional Pilot/),
    ).toHaveCount(0);
    await expect(parent.getByText(/Best grade 100%/)).toBeVisible();

    await expect(lessons).toContainText("Week 2");
    // The two titles become identical. A stale perfect attempt belongs to
    // a previous enrollment and must not replace the current 80 percent.
    await db.exec(
      `update training_resources set content=jsonb_set(content,'{title}','"Reading space"')`,
    );
    await db.query(
      "insert into lesson_quiz_attempts(profile_id,resource_id,questions,correct,submitted_at) values($1,$2,$3::jsonb,5,now()-interval '1 year')",
      [profileId, data.resources[0].id, questions],
    );
    await db.transaction(async (tx) => {
      for (const [caller, expected] of [
        [uid(2), [profileId, other]],
        [uid(9), [outside, fourth]],
        [uid(88), [profileId]],
        [uid(89), [other]],
        [uid(90), [outside]],
        [uid(91), [fourth]],
        [uid(1), [profileId, other, outside, fourth]],
        [uid(41), [profileId, other, outside, fourth]],
        [uid(42), [profileId]],
        [uid(43), []],
        [uid(44), []],
        [uid(55), []],
      ] as const) {
        await tx.query("select set_config('fixture.actor',$1,true)", [caller]);
        const rows = (
          await tx.query<{
            profile_id: string;
            resource_id: string;
            ordinal: number;
            review: unknown;
          }>("select * from paid_iq_staging.grades(null,null)")
        ).rows;
        expect([...new Set(rows.map((x) => x.profile_id))].sort()).toEqual(
          [...expected].sort(),
        );
        for (const row of rows) {
          expect(row.review).toEqual([]);
          expect(row.resource_id).toBe(data.resources[row.ordinal - 1].id);
        }
      }
    });
    expect(
      (await db.query("select id from showcase_profiles")).rows,
    ).toHaveLength(0);
    const owner = await open("owner", uid(1));
    const groups = owner.locator(".owner-report-list .owner-grade-row");
    const rows = groups.locator(".owner-grade-scores li");
    async function checkOwner(expected: number[][], reads: number) {
      await expect(groups).toHaveCount(4);
      await expect(rows).toHaveCount(8);
      for (const [i, person] of people.entries()) {
        const group = groups.filter({
          has: owner.getByRole("heading", {
            name: person.nickname,
            exact: true,
          }),
        });
        await expect(group).toBeVisible();
        for (const [n, percent] of expected[i].entries()) {
          const score = group.locator(".owner-grade-scores li").nth(n);
          await expect(score).toBeVisible();
          await expect(score).toContainText(
            "Lesson " + (n + 1) + ": Reading space",
          );
          await expect(score.locator("b")).toHaveText(percent + "%");
          await expect(score.locator("small")).toContainText(
            percent >= 80 ? "Passed" : "Retry",
          );
        }
      }
      expect(ledger.ownerReads).toBe(reads);
    }
    await checkOwner(initial, 1);
    await owner.reload();
    await checkOwner(initial, 2);
    // Bring every remaining athlete through the same gate in their original tab.
    for (const [i, separate] of athleteTabs.entries()) {
      const content = separate.getByRole("region", {
        name: "Lessons",
        exact: true,
      });
      if (i > 0) {
        for (const [n, percent] of initial[i].entries()) {
          if (percent >= 80) continue;
          const card = content
            .locator("details")
            .filter({ hasText: "Lesson " + (n + 1) + ":" })
            .first();
          await card.locator("summary").first().click();
          await attempt(card, final[i][n] / 20, true);
          if (n === 0 && initial[i][1] < 80) {
            await expect(card).toContainText("Best " + final[i][n] + "%");
            await expect(content).toContainText("Week 1");
            await expect(content).not.toContainText("Lesson 3:");
          }
        }
        await expect(content).toContainText("Week 2 is now open.");
        await separate.reload();
      }
      await expect(content).toContainText("Week 2");
      await expect(content).toContainText("0 of 2 quizzes passed");
      for (const n of [3, 4])
        await expect(
          content.locator("summary").filter({ hasText: "Lesson " + n + ":" }),
        ).toBeVisible();
      await content
        .getByText("Other available lessons (2)", { exact: true })
        .click();
      for (const [n, percent] of final[i].entries()) {
        const summary = content
          .locator("summary")
          .filter({ hasText: "Lesson " + (n + 1) + ":" });
        await expect(summary).toBeVisible();
        await expect(summary).toContainText("Best " + percent + "%");
      }
    }
    for (const [household, guardian] of [parent, familyB].entries()) {
      const selector = guardian.getByLabel("Switch athlete");
      const allowed = people.slice(household * 2, household * 2 + 2);
      expect(
        (
          await selector
            .locator("option")
            .evaluateAll((options) =>
              options.map((o) => (o as HTMLOptionElement).value),
            )
        ).sort(),
      ).toEqual(allowed.map((p) => p.id).sort());
      for (const [idx, person] of allowed.entries()) {
        await selector.selectOption(person.id);
        await guardian.reload();
        await expect(selector).toHaveValue(person.id);
        await expect(
          guardian.getByRole("region", { name: "Week 2", exact: true }),
        ).toBeVisible();
        await guardian.getByText("Earlier weeks (1)", { exact: true }).click();
        const weekOne = guardian.getByRole("region", {
          name: "Week 1",
          exact: true,
        });
        for (const [lesson, percent] of final[household * 2 + idx].entries()) {
          await expect(
            weekOne.locator("article.rf-lesson").nth(lesson),
          ).toContainText("Best grade " + percent + "%");
        }
      }
    }
    // One scheduled check updates all eight scores before any reload.
    await owner.clock.fastForward(5000);
    await checkOwner(final, 3);
    await owner.reload();
    await checkOwner(final, 4);
    expect(new Set(tabs.map((p) => p.context())).size).toBe(7);
    expect(submitted.size).toBe(4);
    for (const [i, person] of people.entries()) {
      const calls = submitted.get(uid(88 + i))!;
      expect(calls).toHaveLength([5, 5, 4, 3][i]);
      const attempts = [...new Set(calls.map((c) => c.attempt))].sort();
      const persisted = (
        await db.query<{ id: string }>(
          "select a.id from lesson_quiz_attempts a join paid_iq_staging.enrollments e on e.profile_id=a.profile_id where a.profile_id=$1 and a.submitted_at>=e.access_started_at order by a.id",
          [person.id],
        )
      ).rows.map((row) => row.id);
      expect(attempts).toHaveLength(i === 3 ? 3 : 4);
      expect(persisted).toEqual(attempts);
    }
    // The old perfect attempt remains recorded but outside this enrollment.
    expect(
      (
        await db.query(
          "select count(*)::int n from lesson_quiz_attempts a join paid_iq_staging.enrollments e on e.profile_id=a.profile_id where a.submitted_at<e.access_started_at",
        )
      ).rows,
    ).toEqual([{ n: 1 }]);
    expect(ledger).toEqual({ saves: 16, videos: 2, ownerReads: 4 });
    expect(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from lesson_video_completions",
        )
      ).rows[0].n,
    ).toBe(1);
    expect(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from lesson_quiz_attempts a join paid_iq_staging.enrollments e on e.profile_id=a.profile_id where a.submitted_at>=e.access_started_at",
        )
      ).rows[0].n,
    ).toBe(15);
  } finally {
    for (const p of tabs) await p.context().close();
    await db.close();
  }
});
