import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("keeps the two fictional lesson identities when titles match, without expanding owner or parent permissions", async () => {
  const db = new PGlite();
  const read = (path: string) =>
    readFileSync(new URL("../backend/" + path, import.meta.url), "utf8");
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$
        select current_setting('request.jwt.claim.sub',true)::uuid $$;
      create table public.account_roles(user_id uuid,role text);
      create table public.player_profiles(id uuid primary key,nickname text,owner_id uuid);
      create table public.showcase_profiles(id uuid primary key,owner_id uuid);
      create table public.training_resources(id uuid primary key,content jsonb);
      create table public.lesson_quiz_attempts(id uuid primary key,profile_id uuid,resource_id uuid,
        submitted_at timestamptz, correct integer, questions jsonb);
      create function public.current_account_role() returns text language sql stable as $$
        select role from public.account_roles where user_id=auth.uid() $$;
      create function public.can_view_athlete(a uuid) returns boolean language sql stable as $$
        select exists(select 1 from public.player_profiles where id=a and owner_id=auth.uid()) $$;
      create function public.operational_staff_eligible(uuid,uuid) returns boolean language sql stable as $$ select false $$;
      create function public.account_is_closing(uuid) returns boolean language sql stable as $$ select false $$;
      insert into auth.users select gen_random_uuid(),'stage-'||label||'@repformed-fixture.invalid',now()
        from unnest(array['owner','parent-a','parent-b']) f(label);
      insert into public.account_roles select id,case when email like 'stage-owner%' then 'owner' else 'parent' end from auth.users;
      insert into public.player_profiles select gen_random_uuid(), 'Player '||n,id
        from auth.users cross join generate_series(1,2) f(n) where email like 'stage-parent%';
      insert into public.showcase_profiles select id,owner_id from public.player_profiles;
      insert into public.training_resources select gen_random_uuid(),jsonb_build_object('title','Repformed Football IQ | '||label)
        from unnest(array['Lesson 1: Stage Footwork','Lesson 2: Stage Leverage']) f(label);
      insert into public.lesson_quiz_attempts select gen_random_uuid(),p.id,r.id,now(),4,'[0,1,2,3,4]'::jsonb
        from public.player_profiles p cross join public.training_resources r;
      ${read("024-owner-showcase-grades.sql")};
      revoke all on function public.lesson_quiz_grades(uuid,uuid) from public,anon,service_role;
      grant execute on function public.lesson_quiz_grades(uuid,uuid) to authenticated;
    `);
    await db.exec(
      "begin;" + read("review/fictional-grade-identity.sql") + "commit;",
    );
    const grades = async () => {
      await db.exec(
        "select set_config('request.jwt.claim.sub',(select user_id::text from account_roles where role='owner'),false);set role authenticated",
      );
      const { rows } = await db.query<{ ordinal: number; resource_id: string }>(
        "select profile_id,resource_id,ordinal,correct,total from public.lesson_quiz_grades(null,null) order by profile_id,ordinal",
      );
      await db.exec("reset role");
      return rows;
    };
    const before = await grades();
    expect(before).toHaveLength(8);
    expect(before.map((row) => row.ordinal)).toEqual([1, 2, 1, 2, 1, 2, 1, 2]);
    expect(new Set(before.map((row) => row.resource_id)).size).toBe(2);
    await db.exec(
      "update public.training_resources set content=jsonb_build_object('title','Same lesson title')",
    );
    expect(await grades()).toEqual(before);
    await db.exec("set role anon");
    await expect(
      db.query("select * from public.lesson_quiz_grades(null,null)"),
    ).rejects.toThrow(/permission denied/);
  } finally {
    await db.close();
  }
}, 30000);
