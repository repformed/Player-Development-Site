-- Fictional staging only. Apply as one transaction. Keep authenticated family
-- visibility separate from authority to write an athlete's own work.
do $check$ begin
 if (select count(*) from auth.users) <> 3 or (select count(*) from auth.users where email in ('stage-owner@repformed-fixture.invalid','stage-parent-a@repformed-fixture.invalid','stage-parent-b@repformed-fixture.invalid')) <> 3 or (select count(*) from public.player_profiles) <> 4 or (select count(*) from public.lesson_quiz_attempts) <> 8 then raise exception 'Unrecognized stage'; end if;
 if has_function_privilege('anon','public.staff_client_service_roster()','EXECUTE') or has_function_privilege('anon','public.iq_help_insights()','EXECUTE') then raise exception 'Unexpected anonymous access'; end if;
end $check$;

do $scope$ begin
 if (select count(*) from public.account_roles)<>3
 or (select count(*) from public.account_roles where role='parent')<>2
 or (select count(*) from public.account_roles where role='owner')<>1
 or exists(select 1 from public.family_athlete_links)
 or exists(select 1 from public.lesson_quiz_releases)
 then raise exception 'Fixture changed'; end if;
 if pg_get_functiondef('public.finish_lesson_video(uuid,uuid)'::regprocedure) is distinct from $expected$CREATE OR REPLACE FUNCTION public.finish_lesson_video(athlete uuid, lesson uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists(select 1 from public.profile_lesson_quizzes(athlete) where resource_id=lesson)
 or not coalesce((public.family_profile_state(athlete)->>'can_record')::boolean,false) then raise exception 'Lesson unavailable'; end if;
 insert into public.lesson_video_completions(profile_id,resource_id) values(athlete,lesson) on conflict do nothing;
end $function$
$expected$ then raise exception 'Review changed finish_lesson_video before applying'; end if;
 if pg_get_functiondef('public.start_lesson_quiz(uuid,uuid)'::regprocedure) is distinct from $expected$CREATE OR REPLACE FUNCTION public.start_lesson_quiz(athlete uuid, lesson uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.lesson_quiz_attempts;
begin
 if not exists(select 1 from public.profile_lesson_quizzes(athlete) where resource_id=lesson)
 or not coalesce((public.family_profile_state(athlete)->>'can_record')::boolean,false) then raise exception 'Quiz unavailable'; end if;
 insert into public.lesson_quiz_attempts(profile_id,resource_id,questions)
 select athlete,lesson,questions from public.lesson_quiz_releases where resource_id=lesson
 on conflict(profile_id,resource_id) where submitted_at is null do update set profile_id=excluded.profile_id returning * into strict a;
 return jsonb_build_object('id',a.id,'questions',(select jsonb_agg(q-'answer'-'feedback' order by n) from jsonb_array_elements(a.questions) with ordinality e(q,n)));
end $function$
$expected$ then raise exception 'Review changed start_lesson_quiz before applying'; end if;
 if pg_get_functiondef('public.submit_lesson_quiz(uuid,jsonb)'::regprocedure) is distinct from $expected$CREATE OR REPLACE FUNCTION public.submit_lesson_quiz(attempt uuid, picks jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.lesson_quiz_attempts; score integer;
begin
 select * into strict a from public.lesson_quiz_attempts where id=attempt for update;
 if not exists(select 1 from public.profile_lesson_quizzes(a.profile_id) where resource_id=a.resource_id)
 or not coalesce((public.family_profile_state(a.profile_id)->>'can_record')::boolean,false) then raise exception 'Quiz unavailable'; end if;
 if a.submitted_at is not null then return a.correct; end if;
 if picks is null or jsonb_typeof(picks)<>'array' or jsonb_array_length(picks)<>jsonb_array_length(a.questions) then raise exception 'Answer each question'; end if;
 if exists(select 1 from jsonb_array_elements(a.questions) with ordinality e(q,n)
 where not exists(select 1 from jsonb_array_elements(q->'choices') with ordinality c(v,i) where to_jsonb(i-1)=picks->((n-1)::int))) then raise exception 'Invalid answer'; end if;
 select count(*) into score from jsonb_array_elements(a.questions) with ordinality e(q,n) where q->'answer'=picks->((n-1)::int);
 update public.lesson_quiz_attempts set answers=picks,correct=score,submitted_at=now() where id=attempt;
 return score;
end $function$
$expected$ then raise exception 'Review changed submit_lesson_quiz before applying'; end if;
end $scope$;
-- Isolated test definitions begin
CREATE OR REPLACE FUNCTION public.finish_lesson_video(athlete uuid, lesson uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if public.current_account_role() is distinct from 'athlete'
 or not exists(select 1 from public.family_athlete_links l where l.profile_id=athlete
               and l.athlete_user_id=auth.uid() and l.revoked_at is null)
 or not coalesce(public.can_view_athlete(athlete),false)
 then raise exception 'Linked athlete required'; end if;
 if not exists(select 1 from public.profile_lesson_quizzes(athlete) where resource_id=lesson)
 or not coalesce((public.family_profile_state(athlete)->>'can_record')::boolean,false) then raise exception 'Lesson unavailable'; end if;
 insert into public.lesson_video_completions(profile_id,resource_id) values(athlete,lesson) on conflict do nothing;
end $function$;
CREATE OR REPLACE FUNCTION public.start_lesson_quiz(athlete uuid, lesson uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.lesson_quiz_attempts;
begin
 if public.current_account_role() is distinct from 'athlete'
 or not exists(select 1 from public.family_athlete_links l where l.profile_id=athlete
               and l.athlete_user_id=auth.uid() and l.revoked_at is null)
 or not coalesce(public.can_view_athlete(athlete),false)
 then raise exception 'Linked athlete required'; end if;
 if not exists(select 1 from public.profile_lesson_quizzes(athlete) where resource_id=lesson)
 or not coalesce((public.family_profile_state(athlete)->>'can_record')::boolean,false) then raise exception 'Quiz unavailable'; end if;
 insert into public.lesson_quiz_attempts(profile_id,resource_id,questions)
 select athlete,lesson,questions from public.lesson_quiz_releases where resource_id=lesson
 on conflict(profile_id,resource_id) where submitted_at is null do update set profile_id=excluded.profile_id returning * into strict a;
 return jsonb_build_object('id',a.id,'questions',(select jsonb_agg(q-'answer'-'feedback' order by n) from jsonb_array_elements(a.questions) with ordinality e(q,n)));
end $function$;
CREATE OR REPLACE FUNCTION public.submit_lesson_quiz(attempt uuid, picks jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.lesson_quiz_attempts; score integer;
begin
 if public.current_account_role() is distinct from 'athlete' then raise exception 'Linked athlete required'; end if;
 select t.* into a from public.lesson_quiz_attempts t
 where t.id=attempt and public.can_view_athlete(t.profile_id)
 and exists(select 1 from public.family_athlete_links l where l.profile_id=t.profile_id
            and l.athlete_user_id=auth.uid() and l.revoked_at is null)
 for update of t;
 if not found then raise exception 'Linked athlete required'; end if;
 if not exists(select 1 from public.profile_lesson_quizzes(a.profile_id) where resource_id=a.resource_id)
 or not coalesce((public.family_profile_state(a.profile_id)->>'can_record')::boolean,false) then raise exception 'Quiz unavailable'; end if;
 if a.submitted_at is not null then return a.correct; end if;
 if picks is null or jsonb_typeof(picks)<>'array' or jsonb_array_length(picks)<>jsonb_array_length(a.questions) then raise exception 'Answer each question'; end if;
 if exists(select 1 from jsonb_array_elements(a.questions) with ordinality e(q,n)
 where not exists(select 1 from jsonb_array_elements(q->'choices') with ordinality c(v,i) where to_jsonb(i-1)=picks->((n-1)::int))) then raise exception 'Invalid answer'; end if;
 select count(*) into score from jsonb_array_elements(a.questions) with ordinality e(q,n) where q->'answer'=picks->((n-1)::int);
 update public.lesson_quiz_attempts set answers=picks,correct=score,submitted_at=now() where id=attempt;
 return score;
end $function$;
revoke all on function public.finish_lesson_video(uuid,uuid),
 public.start_lesson_quiz(uuid,uuid),
 public.submit_lesson_quiz(uuid,jsonb) from public,anon;
grant execute on function public.finish_lesson_video(uuid,uuid),
 public.start_lesson_quiz(uuid,uuid),
 public.submit_lesson_quiz(uuid,jsonb) to authenticated;
-- Isolated test definitions end
do $checks$ declare f record; p record; denied integer:=0; begin
 if exists(select 1 from pg_proc join pg_namespace s on pronamespace=s.oid where s.nspname='public' and proname in ('finish_lesson_video','start_lesson_quiz','submit_lesson_quiz') and has_function_privilege('anon',pg_proc.oid,'EXECUTE')) then raise exception 'Anonymous access'; end if;
 for f in select user_id from public.account_roles loop
  for p in select id,profile_id,resource_id from public.lesson_quiz_attempts loop
   perform set_config('request.jwt.claim.sub',f.user_id::text,true);
   set local role authenticated;
   begin perform public.finish_lesson_video(p.profile_id,p.resource_id);raise exception 'Unexpected video access'; exception when others then if sqlerrm <> 'Linked athlete required' then raise; end if;denied:=denied+1; end;
   begin perform public.start_lesson_quiz(p.profile_id,p.resource_id);raise exception 'Unexpected quiz access'; exception when others then if sqlerrm <> 'Linked athlete required' then raise; end if;denied:=denied+1; end;
   begin perform public.submit_lesson_quiz(p.id,'[]'::jsonb);raise exception 'Unexpected submission access'; exception when others then if sqlerrm <> 'Linked athlete required' then raise; end if;denied:=denied+1; end;
   reset role;
  end loop;
 end loop;
 if denied<>72 or (select count(*) from public.lesson_quiz_attempts)<>8 or exists(select 1 from public.lesson_video_completions) then raise exception 'Unexpected result';end if;
end $checks$;
