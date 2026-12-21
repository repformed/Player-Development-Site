import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sql = (name: string) =>
  readFileSync(new URL("../backend/" + name, import.meta.url), "utf8");
const key = (n: number) =>
  "73000000-0000-4000-8000-" + String(n).padStart(12, "0");
const athlete = key(1),
  sibling = key(2);
it("checks the same paid boundary on list, media, quiz, video, resubmission and pause", async () => {
  const db = new PGlite();
  const get = async (query: string, args: unknown[] = []) =>
    (await db.query<{ v: unknown }>(query, args)).rows[0].v;
  const count = (a = athlete) =>
    get("select count(*)::int v from public.profile_lesson_quizzes($1)", [a]);
  const media = (n: number) =>
    get("select paid_iq_staging.media_allowed($1,$2) v", [athlete, "clip" + n]);
  const begin = async (n: number) =>
    (await get("select public.start_lesson_quiz($1,$2) v", [
      athlete,
      key(n + 10),
    ])) as { id: string; questions: { prompt: string }[] };
  const answer = (attempt: string, correct: number) =>
    get("select public.submit_lesson_quiz($1,$2::jsonb) v", [
      attempt,
      JSON.stringify(
        Array.from({ length: 5 }, (_, i) => (i < correct ? 0 : 1)),
      ),
    ]);
  try {
    await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create table player_profiles(id uuid primary key, owner_id uuid, age_group text);
 create table delivery_client_settings(client_id uuid, state text);
 create table delivery_athlete_settings(profile_id uuid, state text, package_id uuid);
 create table delivery_packages(id uuid primary key, title text);
 create table training_resources(id uuid primary key,status text,review_stage text,visibility text,content jsonb,asset_path text);
 create table lesson_quiz_drafts(resource_id uuid primary key,football_iq boolean);
 -- Fixture-only substitutes for the viewer and learner, independent of the lesson gate.
 create function public.can_view_athlete(a uuid) returns boolean language sql stable as $$
 select a=current_setting('test.selected')::uuid $$;
 create function public.family_profile_state(a uuid) returns jsonb language sql stable as $$
 select jsonb_build_object('can_record',public.can_view_athlete(a)) $$;
 `);
    const quiz = sql("020-lesson-quiz-attempts.sql");
    await db.exec(
      quiz.slice(0, quiz.indexOf("create function public.release_lesson_quiz")),
    );
    await db.exec(sql("review/030-paid-iq-progression-staging.sql"));
    await db.exec(sql("review/paid-iq-access.sql"));
    // Only in this empty in-memory database, connect the candidate to the existing RPCs.
    await db.exec(`create function public.profile_lesson_quizzes(athlete uuid) returns table(resource_id uuid)
 language sql stable as $$ select * from paid_iq_staging.available(athlete) $$;`);
    await db.exec(
      quiz.slice(
        quiz.indexOf("create function public.start_lesson_quiz"),
        quiz.indexOf("create function public.lesson_quiz_grades"),
      ),
    );
    const video = sql("021-lesson-quiz-progress.sql");
    await db.exec(
      video.slice(
        0,
        video.indexOf("create function public.lesson_quiz_roster"),
      ),
    );
    await db.exec(`create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
      select current_setting('test.caller')::uuid $$;`);
    await db.exec(sql("review/paid-iq-calendar.sql"));
    await db.exec(sql("review/paid-iq-rewatch.sql"));
    const caller = (id: string) =>
      db.query("select set_config('test.caller',$1,false)", [id]);
    const calendar = async (id = athlete) =>
      (await get("select paid_iq_staging.parent_calendar($1) v", [id])) as {
        profile_id: string;
        access_started_at: string;
        week: number;
        monday: string;
        lessons: {
          n: number;
          best: number | null;
          watched: boolean;
          attempts: { grade: number }[] | null;
        }[];
      } | null;
    await caller(key(3));
    await db.query("select set_config('test.selected',$1,false)", [athlete]);
    await db.query("insert into delivery_client_settings values($1,'active')", [
      key(3),
    ]);
    const packages = [
      ["foundation", "Foundation"],
      ["fundamentals", "Fundamentals"],
      ["position-development", "Position Development"],
      ["elite-coaching", "Elite Coaching"],
    ];
    for (const [i, [tier, title]] of packages.entries()) {
      await db.query("insert into delivery_packages values($1,$2)", [
        key(51 + i),
        title,
      ]);
      await db.query(
        "insert into paid_iq_staging.package_tiers values($1,$2)",
        [key(51 + i), tier],
      );
    }
    for (const a of [athlete, sibling]) {
      await db.query("insert into player_profiles values($1,$2,'18+')", [
        a,
        key(3),
      ]);
      await db.query(
        "insert into delivery_athlete_settings values($1,'active',$2)",
        [a, key(51)],
      );
      await db.query(
        "insert into paid_iq_staging.enrollments values($1,'foundation','active',now()-interval '9 days',now()-interval '9 days',now()+interval '21 days')",
        [a],
      );
    }
    for (let n = 1; n <= 4; n++) {
      const id = key(n + 10);
      await db.query(
        "insert into training_resources values($1,'published','approved','member_only',$2::jsonb,$3)",
        [id, JSON.stringify({ ages: ["18+"], title: "Item " + n }), "clip" + n],
      );
      await db.query("insert into lesson_quiz_drafts values($1,true)", [id]);
      await db.query(
        "insert into lesson_quiz_releases values($1,1,$2::jsonb)",
        [
          id,
          JSON.stringify(
            Array.from({ length: 5 }, () => ({
              prompt: "Fictional",
              choices: ["A", "B"],
              answer: 0,
            })),
          ),
        ],
      );
      await db.query("insert into paid_iq_staging.curriculum values($1,$2)", [
        n,
        id,
      ]);
    }
    // This is an in-memory eligibility matrix. No checkout or provisioning.
    await db.exec("begin");
    try {
      await db.query(
        "update delivery_packages set title='Renamed plan' where id=$1",
        [key(51)],
      );
      expect(await count()).toBe(2);
      await db.query("insert into delivery_packages values($1,'Foundation')", [
        key(60),
      ]);
      await db.query(
        "update delivery_athlete_settings set package_id=$1 where profile_id=$2",
        [key(60), athlete],
      );
      expect(await count()).toBe(0);
      expect(await media(1)).toBe(false);
      expect(await calendar()).toBeNull();
      for (const [i, tier] of [
        "foundation",
        "fundamentals",
        "position-development",
        "elite-coaching",
      ].entries()) {
        await db.query(
          "update paid_iq_staging.enrollments set tier=$1, state='active' where profile_id=$2",
          [tier, athlete],
        );
        for (const k of [1, 2, 3, 4]) {
          await db.query(
            "update delivery_athlete_settings set package_id=$1 where profile_id=$2",
            [key(50 + k), athlete],
          );
          expect(await count(), tier + " package " + k).toBe(
            k === i + 1 ? 2 : 0,
          );
          expect(await media(1)).toBe(k === i + 1);
        }
        await db.query(
          "update delivery_athlete_settings set package_id=$1 where profile_id=$2",
          [key(51 + i), athlete],
        );
        for (const state of ["pending", "paused", "ended"]) {
          await db.query(
            "update paid_iq_staging.enrollments set state=$1 where profile_id=$2",
            [state, athlete],
          );
          expect(await count(), tier + " " + state).toBe(0);
          expect(await media(1)).toBe(false);
          expect(await calendar()).toBeNull();
          await db.exec("savepoint denied");
          await expect(begin(1)).rejects.toThrow(/unavailable/);
          await db.exec(
            "rollback to savepoint denied; release savepoint denied",
          );
        }
      }
    } finally {
      await db.exec("rollback");
    }
    expect(await count()).toBe(2);
    expect(await count(sibling)).toBe(0);
    expect(await media(1)).toBe(true);
    expect(await media(3)).toBe(false);
    await expect(begin(3)).rejects.toThrow(/unavailable/);
    const finish = (n: number) =>
      db.query("select public.finish_lesson_video($1,$2)", [
        athlete,
        key(10 + n),
      ]);
    await expect(finish(3)).rejects.toThrow(/unavailable/);
    await finish(1);
    await finish(1);
    expect(
      await get("select count(*)::int v from lesson_video_completions"),
    ).toBe(1);
    const first = await calendar();
    expect(first?.profile_id).toBe(athlete);
    expect(Date.parse(first!.access_started_at)).toBeGreaterThan(0);
    expect(first?.week).toBe(1);
    expect(first?.lessons.map((l) => l.n)).toEqual([1, 2]);
    expect(first?.lessons[0].watched).toBe(true);
    expect(first?.lessons[1].watched).toBe(false);
    expect(await calendar(sibling)).toBeNull();
    await caller(key(4)); // a different family with no ownership
    expect(await calendar()).toBeNull();
    await caller(athlete); // even a linked athlete cannot see the guardian calendar
    expect(await calendar()).toBeNull();
    await caller(key(3));
    const a = await begin(1);
    expect(a.questions[0]).not.toHaveProperty("answer");
    expect((await begin(1)).id).toBe(a.id);
    expect(await answer(a.id, 4)).toBe(4);
    expect(await answer(a.id, 0)).toBe(4);
    expect(await answer((await begin(2)).id, 3)).toBe(3);
    expect(await count()).toBe(2);
    expect((await calendar())?.lessons.map((l) => l.best)).toEqual([80, 60]);
    expect(await answer((await begin(2)).id, 4)).toBe(4);
    expect(await answer((await begin(1)).id, 1)).toBe(1);
    expect(await count()).toBe(4);
    expect(await media(3)).toBe(true);
    // A paid week is one release unit. Removing either half, or its approval,
    // must close that pair and every later pair even after two passing grades.
    for (const slot of [1, 2, 3, 4]) {
      const target = key(slot + 10);
      const firstPair = slot <= 2;
      for (const change of [
        "update training_resources set status='draft' where id=$1",
        "update training_resources set review_stage='pending' where id=$1",
        "update training_resources set visibility='staff' where id=$1",
        "update training_resources set content=jsonb_set(content,'{ages}','[]'::jsonb) where id=$1",
        "delete from lesson_quiz_releases where resource_id=$1",
        "update lesson_quiz_drafts set football_iq=false where resource_id=$1",
        "delete from paid_iq_staging.curriculum where resource_id=$1",
      ]) {
        await db.exec("begin");
        try {
          await db.query(change, [target]);
          expect(await count(), change + " at slot " + slot).toBe(
            firstPair ? 0 : 2,
          );
          expect(await media(1)).toBe(!firstPair);
          expect(await media(2)).toBe(!firstPair);
          expect(await media(3)).toBe(false);
          expect(await media(4)).toBe(false);
          const shown = await calendar();
          if (firstPair) expect(shown).toBeNull();
          else expect(shown?.lessons.map((l) => l.n)).toEqual([1, 2]);
        } finally {
          await db.exec("rollback");
        }
      }
    }
    expect(await count()).toBe(4);
    expect(await media(4)).toBe(true);
    const second = await calendar();
    expect(second?.week).toBe(2);
    expect(second?.lessons.map((l) => l.best)).toEqual([80, 80, null, null]);
    expect(second?.lessons[0].attempts?.length).toBe(2);
    // A previously passed pair must not carry over to a new activation window.
    await db.exec(
      "begin; update lesson_quiz_attempts set submitted_at=now()-interval '10 days'; update lesson_video_completions set finished_at=now()-interval '10 days'",
    );
    const reactivated = await calendar();
    expect(reactivated?.week).toBe(1);
    expect(reactivated?.lessons[0]).toMatchObject({
      best: null,
      watched: false,
      attempts: null,
    });
    const rewatch = (who: string, n: number) =>
      db.query("select paid_iq_staging.rewatch($1,$2)", [who, key(10 + n)]);
    for (const [who, n] of [[sibling, 1], [athlete, 3]] as const) {
      await db.exec("savepoint denied");
      await expect(rewatch(who, n)).rejects.toThrow(/unavailable/);
      await db.exec("rollback to savepoint denied; release savepoint denied");
    }
    await rewatch(athlete, 1);
    expect((await calendar())?.lessons[0]).toMatchObject({
      watched: true, best: null, attempts: null,
    });
    // Move the new completion back by one minute inside this activation.
    // A retry should keep that timestamp and never create a second row.
    await db.exec("update lesson_video_completions set finished_at=now()-interval '1 minute'");
    await rewatch(athlete, 1);
    expect(await get("select count(*)::int v from lesson_video_completions")).toBe(1);
    expect(await get("select finished_at=now()-interval '1 minute' v from lesson_video_completions")).toBe(true);
    expect(await get("select watched v from paid_iq_staging.progress($1) where n=1", [athlete])).toBe(true);
    await db.exec("rollback");
    // Fall-back in Chicago ends on Sunday 7 November 2027.
    // Both grades are effective before Sunday ends, yet neither Week 2
    // resource can open until 06:00 UTC (Monday midnight CST).
    await db.exec(
      "update paid_iq_staging.enrollments set access_started_at='2027-11-04T17:00:00Z',verified_at='2027-11-04T17:00:00Z',paid_until='2027-12-04T17:00:00Z'; update lesson_quiz_attempts set submitted_at='2027-11-06T17:00:00Z'",
    );
    for (const n of [3, 4]) {
      for (const [clock, expected] of [
        ["2027-11-08T05:59:59Z", false],
        ["2027-11-08T06:00:00Z", true],
      ] as const) {
        expect(
          await get("select paid_iq_staging.lesson_open($1,$2,$3) v", [
            athlete,
            key(n + 10),
            clock,
          ]),
        ).toBe(expected);
      }
    }
    await db.exec(
      "update paid_iq_staging.enrollments set access_started_at=now()-interval '9 days', verified_at=now()-interval '9 days',paid_until=now()+interval '21 days'; update lesson_quiz_attempts set submitted_at=now()-interval '8 days'",
    );
    const pending = await begin(3);
    await db.exec("update paid_iq_staging.enrollments set paid_until=now()");
    expect(await count()).toBe(0);
    expect(await media(1)).toBe(false);
    expect(await calendar()).toBeNull();
    await expect(answer(pending.id, 5)).rejects.toThrow(/unavailable/);
    await db.exec(
      "update paid_iq_staging.enrollments set verified_at=now(),paid_until=now()+interval '30 days'",
    );
    expect(await count()).toBe(4);
    expect((await calendar())?.week).toBe(2);
    await db.query("select set_config('test.selected',$1,false)", [sibling]);
    expect(await count()).toBe(0);
    expect(await count(sibling)).toBe(2);
    expect(await calendar()).toBeNull();
    expect((await calendar(sibling))?.lessons.map((l) => l.best)).toEqual([
      null,
      null,
    ]);
    await expect(answer(pending.id, 5)).rejects.toThrow(/unavailable/);
    await db.query("select set_config('test.selected',$1,false)", [athlete]);
    await db.query("update delivery_athlete_settings set package_id=$1", [
      key(52),
    ]);
    expect(await count()).toBe(0);
    await db.query("update delivery_athlete_settings set package_id=$1", [
      key(51),
    ]);
    await db.exec("update paid_iq_staging.enrollments set state='paused'");
    expect(await count()).toBe(0);
    expect(await media(1)).toBe(false);
    expect(await calendar()).toBeNull();
    await expect(answer(pending.id, 5)).rejects.toThrow(/unavailable/);
    await db.exec(
      "update paid_iq_staging.enrollments set state='active'; delete from delivery_athlete_settings",
    );
    expect(await count()).toBe(0);
  } finally {
    await db.close();
  }
}, 30000);
