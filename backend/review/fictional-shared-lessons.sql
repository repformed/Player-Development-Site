-- Fictional staging only. Keep parent, athlete, tier and account checks.
CREATE OR REPLACE FUNCTION fictional_iq.complimentary_slot(athlete uuid, lesson uuid, instant timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select exists(select 1 from fictional_iq.slots target join public.player_profiles p on p.id=athlete
join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
join public.delivery_athlete_settings a on a.profile_id=p.id and a.state='active'
join public.delivery_packages d on d.id=a.package_id and d.title in ('Foundation','Fundamentals','Position Development','Elite')
where p.age_group='18+' and target.resource_id=lesson and p.created_at<=instant
and target.n<=2*(1+(date_trunc('week',instant at time zone 'America/Chicago')::date-date_trunc('week',p.created_at at time zone 'America/Chicago')::date)/7)
and not exists(
 select 1 from generate_series(1,target.n+target.n%2) required(n)
 where not exists(select 1 from fictional_iq.slots s join public.training_resources r on r.id=s.resource_id
 join public.lesson_quiz_releases rel on rel.resource_id=r.id
 join public.lesson_quiz_drafts draft on draft.resource_id=r.id and draft.football_iq
 where s.n=required.n and r.status='published' and r.review_stage='approved' and r.visibility='member_only'
 and (s.n>2*((target.n-1)/2) or exists(select 1 from public.lesson_quiz_attempts t
 where t.profile_id=athlete and t.resource_id=s.resource_id and t.submitted_at between p.created_at and instant and jsonb_array_length(t.questions)=5 and t.correct between 4 and 5)))))
$function$;
CREATE OR REPLACE FUNCTION paid_iq_staging.permitted(athlete uuid, lesson uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select public.can_view_athlete(athlete) is true
 and exists (
   select 1 from public.player_profiles p
   join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
   join public.delivery_athlete_settings a on a.profile_id=p.id and a.state='active'
   join paid_iq_staging.package_tiers d on d.package_id=a.package_id
   join paid_iq_staging.enrollments e on e.profile_id=p.id
   join public.training_resources r on r.id=lesson
   join paid_iq_staging.curriculum target on target.resource_id=r.id
   where p.id=athlete and p.age_group='18+'
     and d.tier=e.tier
     and paid_iq_staging.lesson_open(p.id, r.id, now())
     -- Both lessons must be ready together. Do not skip a missing, withdrawn
     -- or age-ineligible earlier slot just because its quiz was once passed.
     and not exists (
       select 1 from generate_series(1,target.ordinal + target.ordinal % 2) required(n)
       where not exists (
         select 1 from paid_iq_staging.curriculum cslot
         join public.training_resources item on item.id=cslot.resource_id
         join public.lesson_quiz_drafts dft on dft.resource_id=item.id and dft.football_iq
         join public.lesson_quiz_releases rel on rel.resource_id=item.id
         where cslot.ordinal=required.n and item.status='published'
           and item.review_stage='approved' and item.visibility='member_only'
          
       )
     )
 );
$function$;
