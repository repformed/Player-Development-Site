-- Read-only inventory. Check returned ordinals before seeding family_paid.curriculum.
-- Media presence does not certify playback or age suitability.
with resources as (
 select r.id, r.content->'ages' ages,
 substring(r.content->>'title' from '(?i)\mLesson +([0-9]{1,4})\M')::int n,
 jsonb_array_length(q.questions)=5 and exists(
  select from storage.objects o where o.bucket_id='training-media' and o.name=r.asset_path
 ) as ready
 from public.training_resources r join public.lesson_quiz_releases q on q.resource_id=r.id
 join public.lesson_quiz_drafts d on d.resource_id=r.id and d.football_iq
 where r.status='published' and r.review_stage='approved' and r.visibility='member_only'
), coverage as (
 select age, ordinal, count(distinct r.id)=1 and bool_and(r.ready) is true as available
 from unnest(array['5–7','8–12','13–17','18+']) as age
 cross join generate_series(1,48) as ordinal
 left join resources r on r.n=ordinal and r.ages ? age
 group by age,ordinal
)
select age,count(*) filter(where available) as ready_slots,
 min((ordinal+1)/2) filter(where not available) as first_incomplete_week,
 array_agg(ordinal order by ordinal) filter(where not available) as review_slots
from coverage group by age order by age;

