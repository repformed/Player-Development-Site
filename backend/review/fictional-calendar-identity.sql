-- Fictional staging only. Bind both known slots to the IDs already used by the owner report.
-- No grant changes. A new curriculum requires a separate reviewed mapping.
do $verify$
begin
 if current_user<>'postgres' or (select count(*) from auth.users)<>7
 or (select count(*) from auth.users where email in ('stage-owner@repformed-fixture.invalid','stage-parent-a@repformed-fixture.invalid','stage-parent-b@repformed-fixture.invalid'))<>3
 or (select count(*) from auth.users where raw_app_meta_data->>'fixture'='dec21-adult')<>4
 or (select count(*) from public.family_athlete_links where revoked_at is null)<>4
 or (select count(*) from public.player_profiles)<>4 or exists(select 1 from public.family_minor_profiles)
 or (select count(*) from public.lesson_quiz_attempts)<>8 or exists(select 1 from public.lesson_quiz_releases)
 or (select count(*) from public.training_resources)<>2
 or (select count(*) from public.training_resources where status='draft' and visibility='member_only' and (
    (id='90000000-0000-4000-8000-000000000030' and content->>'title'='Repformed Football IQ | Lesson 1: Stage Footwork')
    or (id='90000000-0000-4000-8000-000000000031' and content->>'title'='Repformed Football IQ | Lesson 2: Stage Leverage')))<>2
 then raise exception 'Unexpected project or fixture'; end if;
 if pg_get_functiondef('public.parent_iq_calendar(uuid)'::regprocedure) is distinct from $old$CREATE OR REPLACE FUNCTION public.parent_iq_calendar(athlete uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
with family as (select id,date_trunc('week',created_at at time zone 'America/Chicago')::date as monday from public.player_profiles where id=athlete and owner_id=auth.uid() and public.can_view_athlete(id)),
available as (select r.id,r.content->>'title' title from family cross join lateral public.package_iq_lessons(family.id) r),
history as (select a.resource_id id,r.content->>'title' title,a.submitted_at,100.0*a.correct/nullif(jsonb_array_length(a.questions),0) grade from family join public.lesson_quiz_attempts a on a.profile_id=family.id join public.training_resources r on r.id=a.resource_id join public.lesson_quiz_drafts d on d.resource_id=r.id and d.football_iq where a.submitted_at is not null),
items as (select * from available union select id,title from history),
lessons as (select i.*,substring(i.title from '(?i)\mLesson +([0-9]{1,4})\M')::int n,exists(select 1 from public.lesson_video_completions v where v.profile_id=athlete and v.resource_id=i.id) watched,(select max(grade) from history h where h.id=i.id) best,(select jsonb_agg(jsonb_build_object('date',h.submitted_at,'grade',round(h.grade)) order by h.submitted_at desc) from history h where h.id=i.id) attempts from items i)
select jsonb_build_object('monday',monday,'week',least(1+(date_trunc('week',now() at time zone 'America/Chicago')::date-monday)/7,coalesce((select min((n+1)/2) from generate_series(1,coalesce((select max(n) from lessons),0)+1) n where not exists(select 1 from lessons l where l.n=n and l.best>=80)),1)),'lessons',coalesce((select jsonb_agg(to_jsonb(l) order by n) from lessons l),'[]'::jsonb)) from family $function$
$old$
 or pg_get_functiondef('public.iq_week_open(uuid,integer,timestamptz)'::regprocedure) is distinct from $old$CREATE OR REPLACE FUNCTION public.iq_week_open(athlete uuid, lesson_number integer, at_time timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS (
   SELECT 1 FROM public.player_profiles p WHERE p.id=athlete
   AND lesson_number BETWEEN 1 AND 2*(1+(date_trunc('week',at_time AT TIME ZONE 'America/Chicago')::date-date_trunc('week',p.created_at AT TIME ZONE 'America/Chicago')::date)/7)
   AND NOT EXISTS (
     SELECT 1 FROM generate_series(1,2*((lesson_number-1)/2)) required(n)
     WHERE NOT EXISTS (SELECT 1 FROM public.lesson_quiz_attempts a
       JOIN public.training_resources r ON r.id=a.resource_id
       JOIN public.lesson_quiz_drafts d ON d.resource_id=r.id AND d.football_iq
       WHERE a.profile_id=p.id AND a.submitted_at IS NOT NULL
       AND jsonb_array_length(a.questions)>0 AND a.correct*5>=jsonb_array_length(a.questions)*4
       AND substring(r.content->>'title' from '(?i)\mLesson +([0-9]{1,4})\M')::int=required.n)))
$function$
$old$
 then raise exception 'Calendar definition changed'; end if;
end $verify$;

CREATE OR REPLACE FUNCTION public.parent_iq_calendar(athlete uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
with family as (select id,date_trunc('week',created_at at time zone 'America/Chicago')::date as monday from public.player_profiles where id=athlete and owner_id=auth.uid() and public.can_view_athlete(id)),
available as (select r.id,r.content->>'title' title from family cross join lateral public.package_iq_lessons(family.id) r),
history as (select a.resource_id id,r.content->>'title' title,a.submitted_at,100.0*a.correct/nullif(jsonb_array_length(a.questions),0) grade from family join public.lesson_quiz_attempts a on a.profile_id=family.id join public.training_resources r on r.id=a.resource_id join public.lesson_quiz_drafts d on d.resource_id=r.id and d.football_iq where a.submitted_at is not null),
items as (select * from available union select id,title from history),
lessons as (select i.*,case i.id when '90000000-0000-4000-8000-000000000030'::uuid then 1 when '90000000-0000-4000-8000-000000000031'::uuid then 2 end n,exists(select 1 from public.lesson_video_completions v where v.profile_id=athlete and v.resource_id=i.id) watched,(select max(grade) from history h where h.id=i.id) best,(select jsonb_agg(jsonb_build_object('date',h.submitted_at,'grade',round(h.grade)) order by h.submitted_at desc) from history h where h.id=i.id) attempts from items i)
select jsonb_build_object('monday',monday,'week',least(1+(date_trunc('week',now() at time zone 'America/Chicago')::date-monday)/7,coalesce((select min((n+1)/2) from generate_series(1,coalesce((select max(n) from lessons),0)+1) n where not exists(select 1 from lessons l where l.n=n and l.best>=80)),1)),'lessons',coalesce((select jsonb_agg(to_jsonb(l) order by n) from lessons l),'[]'::jsonb)) from family $function$
;
CREATE OR REPLACE FUNCTION public.iq_week_open(athlete uuid, lesson_number integer, at_time timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS (
   SELECT 1 FROM public.player_profiles p WHERE p.id=athlete
   AND lesson_number BETWEEN 1 AND 2*(1+(date_trunc('week',at_time AT TIME ZONE 'America/Chicago')::date-date_trunc('week',p.created_at AT TIME ZONE 'America/Chicago')::date)/7)
   AND NOT EXISTS (
     SELECT 1 FROM generate_series(1,2*((lesson_number-1)/2)) required(n)
     WHERE NOT EXISTS (SELECT 1 FROM public.lesson_quiz_attempts a
       JOIN public.training_resources r ON r.id=a.resource_id
       JOIN public.lesson_quiz_drafts d ON d.resource_id=r.id AND d.football_iq
       WHERE a.profile_id=p.id AND a.submitted_at IS NOT NULL
       AND jsonb_array_length(a.questions)>0 AND a.correct*5>=jsonb_array_length(a.questions)*4
       AND case r.id when '90000000-0000-4000-8000-000000000030'::uuid then 1 when '90000000-0000-4000-8000-000000000031'::uuid then 2 end=required.n)))
$function$
;

do $verify$
declare p record; c jsonb; i integer; checks integer:=0;
begin
 if not exists(select 1 from pg_proc where oid='public.parent_iq_calendar(uuid)'::regprocedure and proacl::text='{postgres=X/postgres,authenticated=X/postgres}' and pg_get_userbyid(proowner)='postgres')
 or not exists(select 1 from pg_proc where oid='public.iq_week_open(uuid,integer,timestamptz)'::regprocedure and proacl::text='{postgres=X/postgres}' and pg_get_userbyid(proowner)='postgres')
 then raise exception 'Unexpected privileges';end if;
 for p in select id, owner_id,nickname from public.player_profiles loop
  perform set_config('request.jwt.claim.sub',p.owner_id::text,true);
  set local role authenticated;
  c:=public.parent_iq_calendar(p.id);
  if jsonb_array_length(c->'lessons') is distinct from 2 or c#>>'{lessons,0,n}' is distinct from '1'
   or c#>>'{lessons,1,n}' is distinct from '2' then raise exception 'Lost lesson order';end if;
  if exists(select 1 from public.player_profiles where owner_id<>p.owner_id) then raise exception 'Parent scope';end if;
  reset role;
  for i in 3..4 loop
    if public.iq_week_open(p.id,i,'2026-12-20 23:59:59 America/Chicago')
      or public.iq_week_open(p.id,i,'2026-12-21 00:00:00 America/Chicago') is distinct from (p.nickname='Fixture 3')
      then raise exception 'Wrong weekly boundary';end if;
  end loop;
  checks:=checks+1;
 end loop;
 if checks<>4 then raise exception 'Missing results';end if;
end $verify$;
