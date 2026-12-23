-- Fictional adult staging only. Map the existing sample workouts by tier.
-- Do not copy a sibling's assignment, personal history or recording privileges.
begin;
create function paid_iq_staging.current_tier(athlete uuid)
returns text language sql stable security definer set search_path='' as $$
 select e.tier from paid_iq_staging.enrollments e
 join fictional_iq.slots s on s.n=1
 where e.profile_id=athlete and e.state='active' and now()<e.paid_until
 and not exists(select from public.showcase_profiles where id=athlete)
 and fictional_iq.open_slot(athlete,s.resource_id,now())
$$;
revoke all on function paid_iq_staging.current_tier(uuid) from public,anon,authenticated,service_role;
alter function public.effective_workout_assignment(uuid) rename to fictional_original_assignment;
create function public.effective_workout_assignment(target_profile uuid)
returns public.member_workout_assignments language plpgsql stable security definer set search_path='' as $$
declare result public.member_workout_assignments; tier_name text;
begin
 if not exists(select from paid_iq_staging.initial_receipts where profile_id=target_profile)
 then return public.fictional_original_assignment(target_profile); end if;
 tier_name:=paid_iq_staging.current_tier(target_profile);
 select p.owner_id,w.id,w.title,w.summary,w.resource_ids,w.version,w.version,w.updated_at,null::uuid
 into result from public.player_profiles p join public.training_workouts w on w.id=case tier_name
 when 'fundamentals' then '1cdb0ae2-c5d2-4a81-ab76-e8eb6c6ca790'::uuid
 when 'position-development' then 'c2cb74ce-8c8e-40b7-9cb3-0c42a66c653f'::uuid
 when 'elite-coaching' then 'c181f874-050f-4765-91ed-031ca1f6c4a1'::uuid end
 where p.id=target_profile and w.version=1 and public.workout_matches_athlete(p.id,w.resource_ids);
 return result;
end $$;
revoke all on function public.effective_workout_assignment(uuid) from public,anon,authenticated,service_role;
alter function public.fictional_practice_media(text) rename to fictional_demo_practice_media;
revoke all on function public.fictional_demo_practice_media(text) from public,anon,authenticated,service_role;
create function public.fictional_practice_media(object_name text)
returns boolean language sql stable security definer set search_path='' as $$
 select public.fictional_demo_practice_media(object_name) or exists(
 select from public.training_resources t join paid_iq_staging.initial_receipts r on r.retired_at is null
 cross join lateral public.effective_workout_assignment(r.profile_id) w
 where t.asset_path=object_name and t.id=any(w.resource_ids) and public.can_view_athlete(r.profile_id))
$$;
revoke all on function public.fictional_practice_media(text) from public,anon;
grant execute on function public.fictional_practice_media(text) to authenticated;
-- Rebind the policy after renaming its original predicate.
alter policy "Fictional practice week media" on storage.objects
using(bucket_id='training-media' and case when name like '%/93000000-%' then public.fictional_practice_media(name) else false end);
-- Both fictional families can have an Elite athlete. The per-profile check below is mandatory.
insert into public.member_training_access(account_id,video_review_enabled,review_coach_id,updated_by)
select distinct s.owner_id,true,r.user_id,r.user_id from public.showcase_profiles s
cross join public.account_roles r where r.role='owner' on conflict(account_id) do nothing;
create or replace function public.can_submit_athlete_video(target_profile uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.player_profiles p
 join public.member_training_access a on a.account_id=p.owner_id and a.video_review_enabled
 join public.account_roles coach on coach.user_id=a.review_coach_id and coach.role='owner'
 where p.id=target_profile and p.age_group='18+' and p.owner_id=auth.uid()
 and public.current_account_role()='parent' and public.family_progress_package(p.id)='Elite'
 and (exists(select from public.showcase_profiles s where s.id=p.id and s.owner_id=p.owner_id)
 or paid_iq_staging.current_tier(p.id)='elite-coaching')
 and not exists(select from public.family_minor_profiles m where m.profile_id=p.id)
 and public.can_view_athlete(p.id) and not public.account_is_closing(p.owner_id))
$$;
create or replace function public.athlete_has_recording(athlete uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.can_submit_athlete_video(athlete) or exists(
 select from public.showcase_week_one(athlete) where item='recording')
$$;
commit;
