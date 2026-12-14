import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const athlete = "20000000-0000-4000-8000-000000000001";
const sibling = "20000000-0000-4000-8000-000000000002";
const owner = "20000000-0000-4000-8000-000000000003";
const lesson = (n: number) =>
  "40000000-0000-4000-8000-" + String(n).padStart(12, "0");

it("enforces show-case Monday Central and both earlier 80% quiz thresholds in an isolated database", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create table player_profiles(id uuid primary key, owner_id uuid, age_group text, created_at timestamptz);
      create table showcase_profiles(id uuid primary key, owner_id uuid);
      create table delivery_athlete_settings(profile_id uuid primary key, state text, package_id uuid);
      create table delivery_client_settings(client_id uuid primary key, state text);
      create table training_resources(id uuid primary key,status text,review_stage text,visibility text,content jsonb);
      create table lesson_quiz_attempts(profile_id uuid, resource_id uuid, submitted_at timestamptz, questions jsonb, correct integer);
      create table lesson_quiz_releases(resource_id uuid primary key);
      create table lesson_quiz_drafts(resource_id uuid primary key, football_iq boolean);
    `);
    await db.exec(
      readFileSync(
        new URL("../backend/025-showcase-week-release.sql", import.meta.url),
        "utf8",
      ),
    );
    for (const profile of [athlete, sibling]) {
      await db.query(
        "insert into player_profiles values ($1,$2,'18+','2027-03-12 20:00:00+00')",
        [profile, owner],
      );
    }
    for (const n of [1, 2, 3, 4]) {
      await db.query(
        "insert into training_resources values ($1,'published','approved','member_only',$2)",
        [
          lesson(n),
          { title: "Repformed Football IQ | Lesson " + n, ages: ["18+"] },
        ],
      );
      await db.query("insert into lesson_quiz_drafts values ($1,true)", [
        lesson(n),
      ]);
    }
    const status = async (profile: string, instant: string) =>
      (
        await db.query<{ open: boolean }>(
          "select public.iq_week_open($1,n,$2) as open from generate_series(1,4) as n",
          [profile, instant],
        )
      ).rows.map((x) => x.open);
    const save = async (profile: string, n: number, score: number) =>
      db.query(
        "insert into lesson_quiz_attempts values ($1,$2,'2027-03-14 10:00:00+00','[0,0,0,0,0]',$3)",
        [profile, lesson(n), score],
      );
    const before = "2027-03-15T04:59:59Z",
      boundary = "2027-03-15T05:00:00Z";
    expect(await status(athlete, boundary)).toEqual([true, true, false, false]);
    await save(athlete, 1, 4);
    await save(athlete, 2, 3);
    await save(sibling, 2, 5);
    expect(await status(athlete, boundary)).toEqual([true, true, false, false]);
    await save(athlete, 2, 4);
    await save(athlete, 2, 1);
    expect(await status(athlete, before)).toEqual([true, true, false, false]);
    expect(await status(athlete, boundary)).toEqual([true, true, true, true]);
    expect(await status(sibling, boundary)).toEqual([true, true, false, false]);
  } finally {
    await db.close();
  }
}, 15000);
