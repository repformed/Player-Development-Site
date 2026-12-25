-- Fictional stage only. Simulated video completion, no changes retained.
begin;
do $trial$
declare learner uuid; parent_id uuid; profile uuid; lesson uuid; attempt jsonb; picks jsonb; trial_no int; result int; cal jsonb;
begin
 select i.athlete_id,p.owner_id,p.id into strict learner,parent_id,profile from paid_iq_staging.initial_receipts i join public.player_profiles p on p.id=i.profile_id
 where p.nickname='Fictional hosted checkout QA' and p.age_group='18+' and i.retired_at is null;
 select coalesce((select version from public.family_athlete_controls where profile_id=profile),0) into result;
 perform set_config('request.jwt.claim.sub',parent_id::text,true);
 set local role authenticated;
 perform public.set_athlete_permission(profile,true,result);
 reset role;
 perform set_config('request.jwt.claim.sub',learner::text,true);
 set local role authenticated;
 if (select count(*) from public.fictional_practice_cards(profile))<>4 or (select count(*) from public.profile_lesson_quizzes(profile))<>2 then raise exception 'week one';end if;
 reset role;
 for trial_no in 1..49 loop
 if trial_no>=4 and trial_no%2=0 then
  update paid_iq_staging.enrollments set access_started_at=now()-((trial_no-2)/2)*interval '7 days' where profile_id=profile;
 end if;
 select resource_id into strict lesson from fictional_iq.slots where slots.n=case when trial_no<=2 then trial_no else trial_no-1 end;
 set local role authenticated;
 perform public.finish_lesson_video(profile,lesson);
 attempt:=public.start_lesson_quiz(profile,lesson);
 if jsonb_array_length(attempt->'questions')<>5 or exists(select from jsonb_array_elements(attempt->'questions') q where q?'answer') then raise exception 'quiz format';end if;
 reset role;
 select jsonb_agg(((q->>'answer')::int+case when trial_no=3 then 1 else 0 end)%3 order by ord)
 into picks from public.lesson_quiz_attempts a cross join lateral jsonb_array_elements(a.questions) with ordinality t(q,ord)
 where a.id=(attempt->>'id')::uuid and a.profile_id=profile;
 set local role authenticated;
 result:=public.submit_lesson_quiz((attempt->>'id')::uuid,picks);
 if result is distinct from (case when trial_no=3 then 0 else 5 end) then raise exception 'grade';end if;
 reset role;
 if trial_no=3 then
 set local role authenticated;
 if (select count(*) from public.athlete_iq_progress(profile) where best_percent=100 and watched)<>2 then raise exception 'lost score';end if;
 if (select count(*) from public.profile_lesson_quizzes(profile))<>2 then raise exception 'early advance';end if;
 reset role;
 end if;
 end loop;
 set local role authenticated;
 if (select count(*) from public.profile_lesson_quizzes(profile))<>48 or (select count(*) from public.fictional_practice_cards(profile))<>96 or (select count(*) from public.athlete_iq_progress(profile) where watched and best_percent=100)<>48 then raise exception 'final week';end if;
 perform set_config('request.jwt.claim.sub',parent_id::text,true);
 cal:=public.parent_iq_calendar(profile);
 if cal is null then raise exception 'no calendar';end if;
 reset role;
end $trial$;
select '48 paid lesson completions, 49 graded attempts, 96 practice cards, calendar passed' as checks;
rollback;