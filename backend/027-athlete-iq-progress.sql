CREATE FUNCTION public.athlete_iq_progress(athlete uuid)
RETURNS TABLE(resource_id uuid, watched boolean, best_percent numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
WITH videos AS (
 SELECT v.resource_id FROM public.lesson_video_completions v WHERE v.profile_id=athlete AND public.can_view_athlete(athlete)
), grades AS (
 SELECT a.resource_id,max(100.0*a.correct/nullif(jsonb_array_length(a.questions),0)) AS best_percent
 FROM public.lesson_quiz_attempts a WHERE a.profile_id=athlete AND public.can_view_athlete(athlete) AND a.submitted_at IS NOT NULL GROUP BY a.resource_id
)
SELECT coalesce(v.resource_id,g.resource_id),v.resource_id IS NOT NULL,g.best_percent
FROM videos v FULL JOIN grades g USING(resource_id)
$$;
REVOKE ALL ON FUNCTION public.athlete_iq_progress(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.athlete_iq_progress(uuid) TO authenticated;