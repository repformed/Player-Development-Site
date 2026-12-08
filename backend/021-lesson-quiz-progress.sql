create table public.lesson_video_completions (
 profile_id uuid references public.player_profiles on delete cascade,
 resource_id uuid references public.training_resources on delete cascade,
 finished_at timestamptz not null default now(), primary key(profile_id,resource_id)
);
alter table public.lesson_video_completions enable row level security;
revoke all on public.lesson_video_completions from public,anon,authenticated;
create function public.finish_lesson_video(athlete uuid,lesson uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.profile_lesson_quizzes(athlete) where resource_id=lesson)
 or not coalesce((public.family_profile_state(athlete)->>'can_record')::boolean,false) then raise exception 'Lesson unavailable'; end if;
 insert into public.lesson_video_completions(profile_id,resource_id) values(athlete,lesson) on conflict do nothing;
end $$;
create function public.lesson_quiz_roster(lesson uuid) returns table(profile_id uuid,nickname text,watched boolean) language sql stable security definer set search_path='' as $$
 select p.id,p.nickname,exists(select 1 from public.lesson_video_completions v where v.profile_id=p.id and v.resource_id=lesson)
 from public.player_profiles p where public.operational_staff_eligible(auth.uid(),p.id) and public.training_matches_athlete(p.id,lesson)
 and exists(select 1 from public.lesson_quiz_releases q where q.resource_id=lesson)
 and not exists(select 1 from public.effective_workout_assignment(p.id) w where w.workout_id is not null and public.workout_matches_athlete(p.id,w.resource_ids) and not (lesson=any(w.resource_ids)))
 order by p.nickname,p.id
$$;
revoke all on function public.finish_lesson_video(uuid,uuid),public.lesson_quiz_roster(uuid) from public,anon;
grant execute on function public.finish_lesson_video(uuid,uuid),public.lesson_quiz_roster(uuid) to authenticated;
