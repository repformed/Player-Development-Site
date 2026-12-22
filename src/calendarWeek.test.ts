import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { it, expect } from "vitest";

it("shows the first unfinished pair, capped by the current week and week 24", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select '50000000-0000-4000-8000-000000000001'::uuid $$;
      create table player_profiles(id uuid, owner_id uuid, created_at timestamptz);
      insert into player_profiles values(auth.uid(),auth.uid(),now()-interval '30 weeks');
      create table training_resources(id uuid, content jsonb);
      insert into training_resources select gen_random_uuid(),jsonb_build_object('title','Lesson '||n||': Fixture') from generate_series(1,48) n;
      create table lesson_quiz_drafts(resource_id uuid,football_iq boolean);
      insert into lesson_quiz_drafts select id,true from training_resources;
      create table lesson_video_completions(resource_id uuid,profile_id uuid);
      create table lesson_quiz_attempts(resource_id uuid,profile_id uuid,submitted_at timestamptz,correct int,questions jsonb);
      create function public.can_view_athlete(uuid) returns boolean language sql as $$select true$$;
      create function public.package_iq_lessons(uuid) returns setof training_resources language sql as $$select * from public.training_resources$$;
    `);
    await db.exec(readFileSync(new URL("../backend/parent-iq-calendar.sql", import.meta.url),"utf8"));
    const week = async () => (await db.query<{w:number}>(
      "select (public.parent_iq_calendar(auth.uid())->>'week')::int w",
    )).rows[0].w;
    expect(await week()).toBe(1);
    for (let n=1;n<=48;n++) {
      await db.query(`insert into lesson_quiz_attempts
        select id,auth.uid(),now(),score,'[1,2,3,4,5]' from training_resources cross join (values(4),(3)) v(score)
        where content->>'title'=$1`, ["Lesson "+n+": Fixture"]);
      expect(await week()).toBe(Math.min(24,1+Math.floor(n/2)));
    }
    await db.exec("update player_profiles set created_at=now()-interval '1 week'");
    expect(await week()).toBe(2);
  } finally {
    await db.close();
  }
}, 30000);
