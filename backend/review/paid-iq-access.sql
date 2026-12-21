-- Disposable staging proposal, following 030. Never apply as an automatic migration.
-- For paid routes only. Keep the invited program and complimentary users separate.
-- The actor comes from the existing database policy, never from a browser parameter.
begin;
-- Titles are presentation text. An unmapped ID, including a lookalike title,
-- cannot confer a tier. Only a trusted fixture setup may populate this table.
create table paid_iq_staging.package_tiers (
 package_id uuid primary key references public.delivery_packages(id) on delete restrict,
 tier text unique not null check(tier in ('foundation','fundamentals','position-development','elite-coaching'))
);
alter table paid_iq_staging.package_tiers enable row level security;
revoke all on paid_iq_staging.package_tiers from public,anon,authenticated,service_role;
create function paid_iq_staging.permitted(athlete uuid, lesson uuid)
returns boolean language sql stable set search_path='' as $$
 select public.can_view_athlete(athlete) is true
 and exists (
   select 1 from public.player_profiles p
   join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
   join public.delivery_athlete_settings a on a.profile_id=p.id and a.state='active'
   join paid_iq_staging.package_tiers d on d.package_id=a.package_id
   join paid_iq_staging.enrollments e on e.profile_id=p.id
   join public.training_resources r on r.id=lesson
   join paid_iq_staging.curriculum target on target.resource_id=r.id
   where p.id=athlete and p.age_group='18+' and (r.content->'ages') ? p.age_group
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
           and (item.content->'ages') ? p.age_group
       )
     )
 );
$$;
create function paid_iq_staging.available(athlete uuid)
returns table(resource_id uuid) language sql stable set search_path='' as $$
 select slot.resource_id from paid_iq_staging.curriculum slot
 where paid_iq_staging.permitted(athlete,slot.resource_id)
 order by slot.ordinal;
$$;
create function paid_iq_staging.media_allowed(athlete uuid, object_name text)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.training_resources r
   where r.asset_path=object_name and paid_iq_staging.permitted(athlete,r.id));
$$;
revoke all on function paid_iq_staging.permitted(uuid,uuid),
  paid_iq_staging.available(uuid),paid_iq_staging.media_allowed(uuid,text)
  from public,anon,authenticated,service_role;
commit;
