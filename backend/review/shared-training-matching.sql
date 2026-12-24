-- Keep age in account and consent checks. Approved content uses position and experience.
CREATE OR REPLACE FUNCTION public.valid_training_content(d jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select jsonb_typeof(d) = 'object'
    and d->>'sport' = 'football'
    and length(btrim(d->>'title')) between 1 and 90
    and d->>'skill' in ('Coordination', 'Footwork', 'Ball skills', 'Game understanding')
    and jsonb_typeof(d->'ages') = 'array' and jsonb_array_length(d->'ages') between 1 and 4
    and not exists (select 1 from jsonb_array_elements_text(d->'ages') a where a not in ('5–7', '8–12', '13–17', '18+'))
    and jsonb_typeof(d->'levels') = 'array' and jsonb_array_length(d->'levels') between 1 and 3
    and not exists (select 1 from jsonb_array_elements_text(d->'levels') l where l not in ('New to the game', 'Building fundamentals', 'Experienced'))
    and jsonb_typeof(d->'positions') = 'array' and jsonb_array_length(d->'positions') <= 16
    and not exists (select 1 from jsonb_array_elements_text(d->'positions') p where p not in ('Explore all positions', 'Quarterback', 'Wide receiver', 'Running back', 'Offensive line', 'Defensive line', 'Linebacker', 'Defensive back', 'Fullback', 'Tight end', 'Cornerback', 'Safety', 'Kicker', 'Punter', 'Long snapper', 'Returner'))
    and jsonb_typeof(d->'minutes') = 'number' and (d->>'minutes')::numeric between 1 and 20
    and jsonb_typeof(d->'steps') = 'array' and jsonb_array_length(d->'steps') between 1 and 100
    and not exists (select 1 from jsonb_array_elements(d->'steps') s where jsonb_typeof(s) <> 'string' or length(btrim(s #>> '{}')) not between 1 and 4000)
    and length((d->'steps')::text) <= 10000
    and jsonb_typeof(d->'equipment') = 'string' and length(d->>'equipment') <= 500
    and jsonb_typeof(d->'lesson') = 'string' and length(d->>'lesson') <= 2000
    and jsonb_typeof(d->'cue') = 'string' and length(d->>'cue') <= 500
    and d->>'kind' in ('movement', 'hands', 'read');
$function$;
CREATE OR REPLACE FUNCTION public.valid_workout_resources(resources uuid[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select resources is not null and cardinality(resources) between 1 and 12
 and cardinality(resources)=(select count(distinct x) from unnest(resources) x)
 and not exists(select 1 from unnest(resources) x where not exists(select 1 from public.training_resources r where r.id=x and r.status='published' and r.visibility='member_only' and (r.content->>'minutes')::numeric=trunc((r.content->>'minutes')::numeric)))
 and (select sum((r.content->>'minutes')::numeric) from public.training_resources r where r.id=any(resources))<=60
 and exists(select 1 from unnest(array['New to the game','Building fundamentals','Experienced']) experience,unnest(array['Explore all positions','Quarterback','Wide receiver','Running back','Offensive line','Defensive line','Linebacker','Defensive back','Fullback','Tight end','Cornerback','Safety','Kicker','Punter','Long snapper','Returner']) position
 where not exists(select 1 from public.training_resources r where r.id=any(resources) and
 (r.review_stage is distinct from 'approved' or not ((r.content->'levels') ? experience) or (jsonb_array_length(r.content->'positions')>0 and not ((r.content->'positions') ? position)))));
$function$;
CREATE OR REPLACE FUNCTION public.workout_matches_athlete(target_profile uuid, resources uuid[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select public.valid_workout_resources(resources) and exists(select 1 from public.player_profiles p where p.id=target_profile
 and ((p.age_group='18+' and not exists(select 1 from public.family_minor_profiles m where m.profile_id=p.id)) or exists(select 1 from public.profile_settings where under18_enabled))
 and not exists(select 1 from public.training_resources r where r.id=any(resources) and
 (not ((r.content->'levels') ? p.experience) or (jsonb_array_length(r.content->'positions')>0 and not ((r.content->'positions') ? p.position)))));
$function$;
CREATE OR REPLACE FUNCTION public.training_matches_athlete(target_profile uuid, resource uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.player_profiles p join public.training_resources r on r.id=resource
 where p.id=target_profile and r.status='published' and r.visibility='member_only'
 and ((p.age_group='18+' and not exists(select 1 from public.family_minor_profiles m where m.profile_id=p.id)) or exists(select 1 from public.profile_settings where under18_enabled))
 and r.review_stage='approved' and (r.content->'levels') ? p.experience and (jsonb_array_length(r.content->'positions')=0 or (r.content->'positions') ? p.position)
 and (exists(select 1 from public.member_training_access a where a.account_id=p.owner_id and r.id=any(a.resource_ids))
 or exists(select 1 from public.effective_workout_assignment(p.id) a where a.workout_id is not null and r.id=any(a.resource_ids) and public.workout_matches_athlete(p.id,a.resource_ids))));
$function$;
CREATE OR REPLACE FUNCTION public.showcase_lesson(athlete uuid, lesson uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.showcase_profiles s
 JOIN public.player_profiles p ON p.id=s.id AND p.owner_id=s.owner_id
 JOIN public.delivery_athlete_settings a ON a.profile_id=p.id AND a.state='active' AND a.package_id IS NOT NULL
 JOIN public.delivery_client_settings c ON c.client_id=p.owner_id AND c.state='active'
 JOIN public.training_resources r ON r.id=lesson AND r.status='published' AND r.review_stage='approved' AND r.visibility='member_only'
 JOIN public.lesson_quiz_releases q ON q.resource_id=r.id
 JOIN public.lesson_quiz_drafts d ON d.resource_id=r.id AND d.football_iq
 WHERE s.id=athlete
 AND public.iq_week_open(athlete,substring(r.content->>'title' from '(?i)\mLesson +([0-9]{1,4})\M')::int,now()))
$function$;
