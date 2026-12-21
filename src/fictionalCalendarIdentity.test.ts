import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";

it("preserves two calendar slots across renames without letting siblings unlock other households", async () => {
  const db = new PGlite();
  const sql = readFileSync("backend/review/fictional-calendar-identity.sql","utf8");
  const originals = sql.split("$old$");
  try {
    await db.exec(`
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid default gen_random_uuid(),email text,raw_app_meta_data jsonb);
      create function auth.uid() returns uuid language sql stable as $$
        select current_setting('request.jwt.claim.sub',true)::uuid $$;
      create table player_profiles(id uuid default gen_random_uuid(),nickname text,owner_id uuid,created_at timestamptz default '2026-12-17T12:00:00Z');
      create table family_athlete_links(revoked_at timestamptz);
      create table family_minor_profiles(id uuid);
      create table training_resources(id uuid, content jsonb,status text default 'draft',visibility text default 'member_only');
      create table lesson_quiz_attempts(profile_id uuid,resource_id uuid,submitted_at timestamptz,correct integer,questions jsonb);
      create table lesson_quiz_drafts(resource_id uuid,football_iq boolean);
      create table lesson_quiz_releases(resource_id uuid);
      create table lesson_video_completions(profile_id uuid,resource_id uuid);
      create function can_view_athlete(a uuid) returns boolean language sql stable as $$
        select exists(select 1 from public.player_profiles where id=a and owner_id=auth.uid()) $$;
      create function package_iq_lessons(a uuid) returns setof training_resources language sql stable as $$
        select * from public.training_resources where false $$;
      insert into auth.users(email) select 'stage-'||label||'@repformed-fixture.invalid' from unnest(array['owner','parent-a','parent-b']) f(label);
      insert into auth.users(raw_app_meta_data) select '{"fixture":"dec21-adult"}'::jsonb from generate_series(1,4);
      insert into player_profiles(nickname,owner_id) select 'Fixture '||n,id from generate_series(0,3) f(n)
        join auth.users on email='stage-parent-'||case when n<2 then 'a' else 'b' end||'@repformed-fixture.invalid';
      insert into family_athlete_links select null from generate_series(1,4);
      insert into training_resources(id,content) values
        ('90000000-0000-4000-8000-000000000030','{"title":"Repformed Football IQ | Lesson 1: Stage Footwork"}'),
        ('90000000-0000-4000-8000-000000000031','{"title":"Repformed Football IQ | Lesson 2: Stage Leverage"}');
      insert into lesson_quiz_drafts select id,true from training_resources;
      insert into lesson_quiz_attempts select p.id,r.id,'2026-12-19T12:00:00Z',right(p.nickname,1)::int+1+right(r.id::text,1)::int,'[0,1,2,3,4]'::jsonb from player_profiles p cross join training_resources r;
      grant usage on schema auth to authenticated;
      grant select on player_profiles to authenticated;
      alter table player_profiles enable row level security;
      create policy parent on player_profiles for select using (owner_id=auth.uid());
      ${originals[1]};
      ${originals[3]};
      revoke all on function parent_iq_calendar(uuid),iq_week_open(uuid,integer,timestamptz) from public;
      grant execute on function parent_iq_calendar(uuid) to authenticated;
    `);
    await db.exec("begin;"+sql+"commit;");
    const verify = async () => db.exec("do $verify$"+sql.split("do $verify$")[2]);
    await db.exec("update training_resources set content=jsonb_build_object('title','Same title')");
    await verify();
    await db.exec("update training_resources set content=jsonb_build_object('title','Lesson 42: Wrong number')");
    await verify();
    const {rows} = await db.query<{allowed:boolean}>(`
      select iq_week_open(id,3,'2026-12-21 00:00 America/Chicago') allowed from player_profiles order by nickname`);
    expect(rows.map(x=>x.allowed)).toEqual([false,false,false,true]);
    await db.exec("select set_config('request.jwt.claim.sub',(select owner_id::text from player_profiles where nickname='Fixture 0'),false)");
    const foreign = await db.query("select parent_iq_calendar(id) c from player_profiles where nickname='Fixture 2'");
    expect(foreign.rows).toEqual([{c:null}]);
  } finally {
    await db.close();
  }
},30000);
