// Run from repo root with @electric-sql/pglite. Never points to a hosted database.
import { URL } from "node:url";
import console from "node:console";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
const read = name => readFileSync(new URL(name,import.meta.url),"utf8");
try {
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create schema paid_iq_staging;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table public.guardian_access_reviews(profile_id uuid primary key,verified_at timestamptz,verification_reference text);
 create table public.member_accounts(user_id uuid primary key,account_type text);
 create table public.player_profiles(id uuid primary key,owner_id uuid,age_group text,guardian_confirmed boolean,nickname text);
 create table public.profile_settings(under18_enabled boolean,child_self_access_enabled boolean);
 create table public.family_minor_profiles(profile_id uuid primary key);
 create table public.guardian_managed_athletes(user_id uuid);
 create table public.family_athlete_invites(profile_id uuid,consumed_at timestamptz,revoked_at timestamptz);
 create function public.account_is_closing(id uuid)returns boolean language sql as $$select false$$;
 create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub')::uuid$$;
 create function public.current_account_role() returns text language sql as $$select 'parent'::text$$;
 insert into public.player_profiles values('90000000-0000-4000-8000-000000000013',gen_random_uuid(),'18+',false,'Fixture 3'),(gen_random_uuid(),gen_random_uuid(),'18+',false,'Fixture 0');
 insert into auth.users select owner_id,nickname||'@repformed-fixture.invalid',now() from public.player_profiles;
 insert into public.member_accounts select owner_id,'parent' from public.player_profiles;
 insert into public.profile_settings values(false,false);`);
 const initial=read('fictional-media-privacy.sql');
 await db.exec(initial.slice(initial.indexOf('create table paid_iq_staging.guardian_scope'),initial.indexOf('-- Keep both kinds')));
 await db.exec(read("fictional-guardian-receipts.sql"));
 await db.exec(read("fictional-guardian-receipts-test.sql"));
 console.log("Guardian receipt tests passed");
} finally { await db.close(); }
