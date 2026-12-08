-- An approved snapshot is separate from the editable staff draft.
create table public.lesson_quiz_releases (
 resource_id uuid primary key references public.training_resources on delete cascade,
 revision integer not null, questions jsonb not null
);
create table public.lesson_quiz_attempts (
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.player_profiles on delete cascade,
 resource_id uuid not null references public.training_resources on delete cascade,
 questions jsonb not null, started_at timestamptz not null default now(),
 answers jsonb, correct integer, submitted_at timestamptz
);
create unique index lesson_quiz_one_open on public.lesson_quiz_attempts(profile_id,resource_id) where submitted_at is null;
alter table public.lesson_quiz_attempts enable row level security;
alter table public.lesson_quiz_releases enable row level security;
revoke all on public.lesson_quiz_attempts,public.lesson_quiz_releases from public,anon,authenticated;

create function public.release_lesson_quiz(lesson uuid, expected_revision integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.current_account_role() not in ('owner','manager') or public.current_account_role() is null then raise exception 'Staff approval required'; end if;
 insert into public.lesson_quiz_releases select resource_id,revision,questions from public.lesson_quiz_drafts where resource_id=lesson and revision=expected_revision
 on conflict(resource_id) do update set revision=excluded.revision,questions=excluded.questions;
 if not found then raise exception 'Reopen the latest quiz draft'; end if;
end $$;

create function public.profile_lesson_quizzes(athlete uuid) returns table(resource_id uuid) language sql stable security definer set search_path='' as $$
 select r.id from public.athlete_training_plan(athlete) r join public.lesson_quiz_releases q on q.resource_id=r.id where r.review_stage='approved'
$$;
create function public.start_lesson_quiz(athlete uuid,lesson uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.lesson_quiz_attempts;
begin
 if not exists(select 1 from public.profile_lesson_quizzes(athlete) where resource_id=lesson)
 or not coalesce((public.family_profile_state(athlete)->>'can_record')::boolean,false) then raise exception 'Quiz unavailable'; end if;
 insert into public.lesson_quiz_attempts(profile_id,resource_id,questions)
 select athlete,lesson,questions from public.lesson_quiz_releases where resource_id=lesson
 on conflict(profile_id,resource_id) where submitted_at is null do update set profile_id=excluded.profile_id returning * into strict a;
 return jsonb_build_object('id',a.id,'questions',(select jsonb_agg(q-'answer'-'feedback' order by n) from jsonb_array_elements(a.questions) with ordinality e(q,n)));
end $$;
create function public.submit_lesson_quiz(attempt uuid,picks jsonb) returns integer language plpgsql security definer set search_path='' as $$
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
end $$;
create function public.lesson_quiz_grades(athlete uuid,lesson uuid)
 returns table(nickname text,profile_id uuid,title text,submitted_at timestamptz,correct integer,total integer,review jsonb)
 language sql stable security definer set search_path='' as $$
 select p.nickname,a.profile_id,r.content->>'title',a.submitted_at,a.correct,jsonb_array_length(a.questions),
 (select jsonb_agg(jsonb_build_object('prompt',q->>'prompt','correct',(q->'answer')=(a.answers->((n-1)::int)),'feedback',q->>'feedback') order by n) from jsonb_array_elements(a.questions) with ordinality e(q,n))
 from public.lesson_quiz_attempts a join public.player_profiles p on p.id=a.profile_id join public.training_resources r on r.id=a.resource_id
 where a.submitted_at is not null and (athlete is null or a.profile_id=athlete) and (lesson is null or a.resource_id=lesson)
 and (public.can_view_athlete(a.profile_id) or public.operational_staff_eligible(auth.uid(),a.profile_id))
 order by a.submitted_at desc,a.id
$$;
revoke all on function public.release_lesson_quiz(uuid,integer),public.profile_lesson_quizzes(uuid),public.start_lesson_quiz(uuid,uuid),public.submit_lesson_quiz(uuid,jsonb),public.lesson_quiz_grades(uuid,uuid) from public,anon;
grant execute on function public.release_lesson_quiz(uuid,integer),public.profile_lesson_quizzes(uuid),public.start_lesson_quiz(uuid,uuid),public.submit_lesson_quiz(uuid,jsonb),public.lesson_quiz_grades(uuid,uuid) to authenticated;
