CREATE FUNCTION public.iq_week_open(athlete uuid, lesson_number integer, at_time timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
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
$$;
REVOKE ALL ON FUNCTION public.iq_week_open(uuid,integer,timestamptz) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.showcase_lesson(athlete uuid,lesson uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.showcase_profiles s
 JOIN public.player_profiles p ON p.id=s.id AND p.owner_id=s.owner_id
 JOIN public.delivery_athlete_settings a ON a.profile_id=p.id AND a.state='active' AND a.package_id IS NOT NULL
 JOIN public.delivery_client_settings c ON c.client_id=p.owner_id AND c.state='active'
 JOIN public.training_resources r ON r.id=lesson AND r.status='published' AND r.review_stage='approved' AND r.visibility='member_only'
 JOIN public.lesson_quiz_releases q ON q.resource_id=r.id
 JOIN public.lesson_quiz_drafts d ON d.resource_id=r.id AND d.football_iq
 WHERE s.id=athlete AND (r.content->'ages') ? p.age_group
 AND public.iq_week_open(athlete,substring(r.content->>'title' from '(?i)\mLesson +([0-9]{1,4})\M')::int,now()))
$$;