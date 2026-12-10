CREATE OR REPLACE FUNCTION public.lesson_quiz_grades(athlete uuid, lesson uuid)
 RETURNS TABLE(nickname text, profile_id uuid, title text, submitted_at timestamp with time zone, correct integer, total integer, review jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.nickname,a.profile_id,r.content->>'title',a.submitted_at,a.correct,jsonb_array_length(a.questions),
 '[]'::jsonb
 from public.lesson_quiz_attempts a join public.player_profiles p on p.id=a.profile_id join public.training_resources r on r.id=a.resource_id
 where a.submitted_at is not null and (athlete is null or a.profile_id=athlete) and (lesson is null or a.resource_id=lesson)
 and (public.can_view_athlete(a.profile_id) or public.operational_staff_eligible(auth.uid(),a.profile_id)
      or (public.current_account_role()='owner' and not public.account_is_closing(auth.uid())
          and not public.account_is_closing(p.owner_id) and exists (
            select 1 from public.showcase_profiles s join auth.users u on u.id=auth.uid()
            where s.id=p.id and s.owner_id=p.owner_id and u.email_confirmed_at is not null)))
 order by a.correct::numeric/nullif(jsonb_array_length(a.questions),0) desc nulls last,a.submitted_at desc,a.id
$function$
