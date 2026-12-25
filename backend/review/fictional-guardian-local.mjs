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
 await db.exec(`
 create or replace function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub')::uuid$$;
 create or replace function public.current_account_role() returns text language sql as $$
 select case when email='stage-owner@repformed-fixture.invalid' then 'owner' else 'parent' end from auth.users where id=auth.uid()$$;
 insert into auth.users values(gen_random_uuid(),'stage-owner@repformed-fixture.invalid',now());`);
 await db.exec(read('fictional-parent-call.sql'));
 await db.exec(read('fictional-parent-call-test.sql'));
 // Local synthetic minor only. Each side of the call has a separate transaction.
 const {rows:[family]}=await db.query("select id,owner_id from player_profiles where nickname='Fixture 3'");
 const {rows:[staff]}=await db.query("select id from auth.users where email='stage-owner@repformed-fixture.invalid'");
 await db.exec(`insert into paid_iq_staging.call_reviewers values('${staff.id}',now()+interval '1 hour');
 set request.jwt.claim.sub='${family.owner_id}';`);
 const {rows:[ticket]}=await db.query("select paid_iq_staging.request_call('fictional-review-v1',true,true,false) as id");
 await db.exec(`set request.jwt.claim.sub='${staff.id}'`);
 if(!(await db.query("select paid_iq_staging.confirm_call($1,'fictional-review-v1',true,true,false) as ok",[ticket.id])).rows[0].ok)throw Error("call failed");
 await db.exec(`set request.jwt.claim.sub='${family.owner_id}';
 update player_profiles set age_group='8–12',guardian_confirmed=true where id='${family.id}';
 insert into family_minor_profiles values('${family.id}');`);
 const check = async (query,expected=true)=>{
   if((await db.query("select "+query+" as ok")).rows[0].ok!==expected)throw Error(query);
 };
 const redeem = `paid_iq_staging.redeem_call('${ticket.id}','${family.id}')`;
 await check(redeem);
 await check(redeem,false);
 await check(`paid_iq_staging.guardian_permission('${family.id}','login')`);
 await check(`paid_iq_staging.guardian_permission('${family.id}','updates')`,false);
 await check(`public.child_access_ready('${family.id}')`,false);
 await check(`public.withdraw_fictional_child_access('${family.id}')`);
 await check(`paid_iq_staging.guardian_permission('${family.id}','login')`,false);
 console.log("Two-party review, redemption, locked enrollment and withdrawal passed");
} finally { await db.close(); }
