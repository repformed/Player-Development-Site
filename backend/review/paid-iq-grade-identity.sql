-- Isolated proposal for the enrolled curriculum. No public RPC replacement or grants.
-- Use the same viewer/owner constraints as 024. No responses contain answers.
begin;
create function paid_iq_staging.grades(athlete uuid, lesson uuid)
returns table(nickname text, profile_id uuid, title text, submitted_at timestamptz,
  correct integer, total integer, review jsonb, resource_id uuid, ordinal integer)
language sql stable set search_path='' as $$
 select p.nickname, a.profile_id, r.content->>'title', a.submitted_at, a.correct,
        jsonb_array_length(a.questions), '[]'::jsonb, a.resource_id, c.ordinal
 from public.lesson_quiz_attempts a
 join public.player_profiles p on p.id=a.profile_id
 join public.training_resources r on r.id=a.resource_id
 join paid_iq_staging.curriculum c on c.resource_id=a.resource_id
 join paid_iq_staging.enrollments e on e.profile_id=a.profile_id
 where (athlete is null or a.profile_id=athlete)
   and (lesson is null or a.resource_id=lesson)
   and e.state='active' and now() >= e.verified_at and now() < e.paid_until
   and a.submitted_at between e.access_started_at and now()
   and jsonb_array_length(a.questions)>0
   and a.correct between 0 and jsonb_array_length(a.questions)
   and (
     public.can_view_athlete(a.profile_id)
     or public.operational_staff_eligible(auth.uid(),a.profile_id)
     or (public.current_account_role()='owner' and not public.account_is_closing(auth.uid())
       and not public.account_is_closing(p.owner_id) and exists (
         select 1 from public.showcase_profiles s join auth.users u on u.id=auth.uid()
         where s.id=p.id and s.owner_id=p.owner_id and u.email_confirmed_at is not null))
   )
 order by a.correct::numeric/nullif(jsonb_array_length(a.questions),0) desc nulls last,
   a.submitted_at desc,a.id
$$;
revoke all on function paid_iq_staging.grades(uuid,uuid)
  from public,anon,authenticated,service_role;
commit;
