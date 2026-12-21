-- Disposable review only. No app grants, live RPC replacements or provider calls.
-- Use the same allowed slots, activation window and best attempt for both roles.
begin;
create function paid_iq_staging.progress(athlete uuid)
returns table(resource_id uuid, n integer, watched boolean, best_percent numeric)
language sql stable set search_path='' as $$
 select s.resource_id, s.ordinal,
   exists (select 1 from public.lesson_video_completions v
           where v.profile_id=e.profile_id and v.resource_id=s.resource_id
             and v.finished_at between e.access_started_at and now()),
   (select max(100.0*a.correct / nullif(jsonb_array_length(a.questions),0))
      from public.lesson_quiz_attempts a
     where a.profile_id=e.profile_id and a.resource_id=s.resource_id
       and a.submitted_at between e.access_started_at and now()
       and a.correct between 0 and jsonb_array_length(a.questions))
 from paid_iq_staging.available(athlete) x
 join paid_iq_staging.curriculum s on s.resource_id=x.resource_id
 join paid_iq_staging.enrollments e on e.profile_id=athlete
 order by s.ordinal
$$;

create function paid_iq_staging.parent_calendar(athlete uuid)
returns jsonb language sql stable set search_path='' as $$
 with family as (
   select p.id, e.access_started_at,
     date_trunc('week',e.access_started_at at time zone 'America/Chicago')::date monday
   from public.player_profiles p
   join paid_iq_staging.enrollments e on e.profile_id=p.id
   where p.id=athlete and p.owner_id=auth.uid() and public.can_view_athlete(p.id)
 ), lessons as (
   select x.resource_id id, x.n, r.content->>'title' title, x.watched, x.best_percent best,
     (select jsonb_agg(jsonb_build_object('date',a.submitted_at,'grade',
        100.0*a.correct/nullif(jsonb_array_length(a.questions),0))
        order by a.submitted_at desc, a.id)
      from public.lesson_quiz_attempts a
      where a.profile_id=f.id and a.resource_id=x.resource_id
        and a.submitted_at between f.access_started_at and now()
        and jsonb_array_length(a.questions)>0
        and a.correct between 0 and jsonb_array_length(a.questions)) attempts
   from family f cross join lateral paid_iq_staging.progress(f.id) x
   join public.training_resources r on r.id=x.resource_id
 )
 select jsonb_build_object('profile_id',f.id,'access_started_at',f.access_started_at,
   'monday',f.monday,
   'week',(select (max(n)+1)/2 from lessons),
   'lessons',(select jsonb_agg(to_jsonb(l) order by n) from lessons l))
 from family f where exists (select 1 from lessons)
$$;
revoke all on function paid_iq_staging.progress(uuid),
  paid_iq_staging.parent_calendar(uuid) from public,anon,authenticated,service_role;
commit;
