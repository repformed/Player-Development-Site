import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const id = (n: number) =>
  "60000000-0000-4000-8000-" + String(n).padStart(12, "0");
const tiers = [
  "foundation",
  "fundamentals",
  "position-development",
  "elite-coaching",
];
const start = "2027-03-12T19:00:00Z";
const sunday = "2027-03-15T04:59:59Z";
const monday = "2027-03-15T05:00:00Z";
const thirdMonday = "2027-03-22T05:00:00Z";

it("uses one paid progression rule across four tiers and leaves invited profiles outside it", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table player_profiles(id uuid primary key, created_at timestamptz default '2026-01-01');
      create table training_resources(id uuid primary key, status text, review_stage text, visibility text);
      create table lesson_quiz_attempts(profile_id uuid, resource_id uuid, submitted_at timestamptz, questions jsonb, correct integer);
      create table lesson_quiz_releases(resource_id uuid primary key);
      create table lesson_quiz_drafts(resource_id uuid primary key, football_iq boolean);
    `);
    await db.exec(
      readFileSync(
        new URL(
          "../backend/review/030-paid-iq-progression-staging.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    for (let n = 1; n <= 48; n++) {
      await db.query(
        "insert into training_resources values($1,'published','approved','member_only')",
        [id(100 + n)],
      );
      await db.query("insert into paid_iq_staging.curriculum values($1,$2)", [
        n,
        id(100 + n),
      ]);
      await db.query("insert into lesson_quiz_releases values($1)", [
        id(100 + n),
      ]);
      await db.query("insert into lesson_quiz_drafts values($1,true)", [
        id(100 + n),
      ]);
    }
    for (let n = 1; n <= 8; n++)
      await db.query("insert into player_profiles(id) values($1)", [id(n)]);
    await db.query(
      "insert into paid_iq_staging.enrollments(profile_id,tier,state) values($1,'foundation','pending'),($2,'fundamentals','ended')",
      [id(5), id(6)],
    );
    const gate = async (n: number, l: number, t: string) =>
      (
        await db.query<{ open: boolean }>(
          "select paid_iq_staging.lesson_open($1,$2,$3) as open",
          [id(n), id(100 + l), t],
        )
      ).rows[0].open;
    const save = async (
      n: number,
      l: number,
      score: number,
      t = "2027-03-14T12:00:00Z",
      questions = "[0,0,0,0,0]",
    ) =>
      db.query(
        "insert into lesson_quiz_attempts values($1,$2,$3,$4::jsonb,$5)",
        [id(n), id(100 + l), t, questions, score],
      );
    for (const [i, tier] of tiers.entries()) {
      const n = i + 1;
      await db.query(
        "insert into paid_iq_staging.enrollments values($1,$2,'active',$3,$3,$3::timestamptz+interval '1 year')",
        [id(n), tier, start],
      );
      expect(await gate(n, 1, "2027-03-12T18:59:59Z")).toBe(false);
      expect(await gate(n, 1, start)).toBe(true);
      expect(await gate(n, 2, start)).toBe(true);
      expect(await gate(n, 3, monday)).toBe(false);
      await save(n, 1, 4);
      await save(n, 2, 3);
      await save(n, 2, 5, "2027-03-10T18:00:00Z");
      await save(n, 2, 5, "2027-03-15T05:01:00Z");
      expect(await gate(n, 3, monday)).toBe(false);
      await save(n, 2, 4);
      await save(n, 2, 1);
      expect(await gate(n, 3, sunday)).toBe(false);
      expect(await gate(n, 3, monday)).toBe(true);
      expect(await gate(n, 4, monday)).toBe(true);
      expect(await gate(n, 5, thirdMonday)).toBe(false);
      await save(n, 3, 4, "2027-03-20T12:00:00Z");
      await save(n, 4, 4, "2027-03-20T12:00:00Z");
      expect(await gate(n, 5, thirdMonday)).toBe(true);
      expect(await gate(n, 99, thirdMonday)).toBe(false);
      // All 24 weeks, beginning in March and ending in August, in CDT from week two.
      for (let week = 3; week <= 24; week++) {
        const first = week * 2 - 1;
        const boundary = Date.parse(thirdMonday) + (week - 3) * 604800000;
        const before = new Date(boundary - 1).toISOString();
        const at = new Date(boundary).toISOString();
        const next = new Date(boundary + 604800000).toISOString();
        expect(await gate(n, first, before)).toBe(false);
        expect(await gate(n, first + 1, before)).toBe(false);
        expect(await gate(n, first, at)).toBe(true);
        expect(await gate(n, first + 1, at)).toBe(true);
        await save(n, first, 4, at);
        await save(n, first + 1, 79, at, JSON.stringify(Array(100).fill(0)));
        expect(await gate(n, first + 2, next)).toBe(false);
        await save(n, first + 1, 80, at, JSON.stringify(Array(100).fill(0)));
        await save(n, first + 1, 0, at);
        expect(await gate(n, first + 2, next)).toBe(week < 24);
      }
    }
    // An expiry is exclusive, even with a passing quiz history.
    expect(await gate(1, 1, "2028-03-12T19:00:00Z")).toBe(false);
    await expect(
      db.query(
        "insert into paid_iq_staging.enrollments values($1,'foundation','active',now(),now(),null)",
        [id(7)],
      ),
    ).rejects.toThrow(/check constraint/);
    // Sibling 8 has a paid grant of its own but none of the other four profiles' grades.
    await db.query(
      "insert into paid_iq_staging.enrollments values($1,'elite-coaching','active',$2,$2,$2::timestamptz+interval '1 year')",
      [id(8), start],
    );
    expect(await gate(8, 2, monday)).toBe(true);
    expect(await gate(8, 3, monday)).toBe(false);
    // The fall-back week has 169 hours. Both local 01:30 occurrences
    // on Sunday and the last second before Monday must stay locked.
    await db.query("insert into player_profiles(id) values($1)", [id(9)]);
    await db.query(
      "insert into paid_iq_staging.enrollments values($1,'foundation','active',$2,$2,$2::timestamptz+interval '1 year')",
      [id(9), "2027-11-01T05:00:00Z"],
    );
    await save(9, 1, 4, "2027-11-02T19:00:00Z");
    await save(9, 2, 5, "2027-11-02T19:05:00Z");
    for (const t of [
      "2027-11-07T06:30:00Z",
      "2027-11-07T07:30:00Z",
      "2027-11-08T05:59:59Z",
    ]) {
      expect(await gate(9, 3, t)).toBe(false);
      expect(await gate(9, 4, t)).toBe(false);
    }
    expect(await gate(9, 3, "2027-11-08T06:00:00Z")).toBe(true);
    expect(await gate(9, 4, "2027-11-08T06:00:00Z")).toBe(true);
    expect(await gate(5, 1, monday)).toBe(false);
    expect(await gate(6, 1, monday)).toBe(false);
    expect(await gate(7, 1, monday)).toBe(false);
    await db.query(
      "update paid_iq_staging.enrollments set state='paused' where profile_id=$1",
      [id(3)],
    );
    expect(await gate(3, 1, monday)).toBe(false);
    await db.query(
      "update training_resources set review_stage='draft' where id=$1",
      [id(101)],
    );
    expect(await gate(1, 1, start)).toBe(false);
    await db.exec("set role authenticated");
    await expect(
      db.query("select * from paid_iq_staging.enrollments"),
    ).rejects.toThrow(/permission denied/);
    await expect(gate(1, 1, start)).rejects.toThrow(/permission denied/);
  } finally {
    await db.close();
  }
}, 30000);
