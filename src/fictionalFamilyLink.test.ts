import { PGlite } from "@electric-sql/pglite";
import { mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";

const source = (file: string) =>
  readFileSync(new URL("../backend/" + file, import.meta.url), "utf8");
const id = (n: number) =>
  "13000000-0000-4000-8000-" + String(n).padStart(12, "0");
const fn = (s: string, name: string) => {
  const i = s.indexOf(name),
    j = s.indexOf("$$;", i);
  if (i < 0 || j < i) throw Error("Missing fixture SQL: " + name);
  return s.slice(i, j + 3);
};
it("links four adult fixtures through the invite functions, survives database restart, and enforces revocation", async () => {
  const folder = await mkdtemp(join(tmpdir(), "repformed-link-test-"));
  let db = new PGlite(folder);
  const actor = (n: number) =>
    db.query("select set_config('fixture.actor',$1,false)", [id(n)]);
  const query = async <T>(sql: string, value: string) =>
    (await db.query<{ v: T }>(sql, [value])).rows[0].v;
  const invite = (n: number) =>
    query<string>("select public.create_athlete_invite($1) v", id(n));
  const accept = (code: string) =>
    query<string>("select public.accept_athlete_invite($1) v", code);
  const visible = (n: number) =>
    query<boolean>("select public.can_view_athlete($1) v", id(n));
  const revoke = (n: number) =>
    query("select public.remove_athlete_access($1) v", id(n));
  try {
    const family = source("004-family-athletes.sql");
    const closure = source("010-account-invitations-and-closure.sql");
    await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select current_setting('fixture.actor')::uuid $$;
    create table public.player_profiles(id uuid primary key,owner_id uuid,age_group text);
    create table public.member_accounts(user_id uuid primary key, account_type text);
    create table public.account_roles(user_id uuid primary key, role text);
    create table public.profile_settings(under18_enabled boolean,child_self_access_enabled boolean);
    insert into public.profile_settings values(false,false);
    create table public.account_closures(user_id uuid,state text);
    create table public.family_minor_profiles(profile_id uuid primary key);
    ${family.slice(family.indexOf("create table public.family_athlete_controls"), family.indexOf("-- A parent editing"))}
    ${fn(source("003-account-levels.sql"), "create function public.current_account_role(")}
    ${fn(family, "create function public.child_access_ready(")}
    ${fn(closure, "create function public.account_is_closing(")}
    ${fn(closure, "create or replace function public.can_view_athlete(")}
    ${fn(family, "create function public.create_athlete_invite(")}
    ${fn(family, "create function public.accept_athlete_invite(")}
    ${fn(family, "create function public.remove_athlete_access(")}
  `);
    // Only fictional identities. No provider sign-in, real messages or tokens.
    for (const n of [1, 2, 3, 4, 5, 6, 7]) {
      await db.query("insert into auth.users values ($1,now())", [id(n)]);
      await db.query("insert into member_accounts values ($1,$2)", [
        id(n),
        n <= 2 ? "parent" : "adult",
      ]);
      if (n <= 2 || n === 7)
        await db.query("insert into account_roles values($1,$2)", [
          id(n),
          n === 7 ? "owner" : "parent",
        ]);
    }
    for (let i = 0; i < 4; i++) {
      const profile = i + 10,
        parent = i < 2 ? 1 : 2;
      await db.query("insert into player_profiles values($1,$2,'18+')", [
        id(profile),
        id(parent),
      ]);
      await db.query(
        "insert into family_athlete_controls(profile_id,self_recording_allowed) values($1,true)",
        [id(profile)],
      );
      await actor(parent);
      const old = await invite(profile),
        fresh = await invite(profile);
      await actor(7);
      await expect(accept(fresh)).rejects.toThrow(/separate Athlete/);
      if (i === 1) {
        await actor(3);
        await expect(accept(fresh)).rejects.toThrow(/already has/);
      }
      await actor(i + 3);
      await expect(accept(old)).rejects.toThrow(/expired/);
      expect(await accept(fresh)).toBe(id(profile));
      await expect(accept(fresh)).rejects.toThrow(/expired/);
    }
    await db.close();
    db = new PGlite(folder);
    for (let user = 1; user <= 7; user++) {
      await actor(user);
      for (let i = 0; i < 4; i++) {
        const parent = i < 2 ? 1 : 2;
        expect(await visible(10 + i)).toBe(user === parent || user === 3 + i);
      }
    }
    await actor(2);
    await expect(revoke(10)).rejects.toThrow(/Only the parent/);
    await actor(1);
    await revoke(10);
    const reinvite = await invite(10);
    await actor(3);
    expect(await visible(10)).toBe(false);
    expect(await accept(reinvite)).toBe(id(10));
    expect(await visible(10)).toBe(true);
    await revoke(10);
    expect(await visible(10)).toBe(false);
    await actor(4);
    expect(await visible(11)).toBe(true);
  } finally {
    if (!db.closed) await db.close();
    await rm(folder, { recursive: true, force: true });
  }
}, 60000);
