alter table public.lesson_quiz_drafts add column football_iq boolean not null default false;
update public.lesson_quiz_drafts set football_iq=true where resource_id='5e1f91de-75a9-46a6-ad39-6614cbb4c70d';
grant insert(resource_id,questions,football_iq) on public.lesson_quiz_drafts to authenticated;

create function public.package_iq_matches(athlete uuid, lesson uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.player_profiles p
 join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
 left join public.delivery_athlete_settings a on a.profile_id=p.id
 join public.training_resources r on r.id=lesson
 join public.lesson_quiz_releases q on q.resource_id=r.id
 join public.lesson_quiz_drafts d on d.resource_id=r.id and d.football_iq
 where p.id=athlete and coalesce(a.state,'active')='active'
 and (p.age_group='18+' or exists(select 1 from public.profile_settings where under18_enabled))
 and (r.content->'ages') ? p.age_group and r.status='published' and r.review_stage='approved' and r.visibility='member_only')
$$;
revoke all on function public.package_iq_matches(uuid,uuid) from public,anon,authenticated;
create function public.package_iq_media(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.training_resources r join public.player_profiles p on public.can_view_athlete(p.id)
 where r.asset_path=object_name and public.package_iq_matches(p.id,r.id))
$$;
revoke all on function public.package_iq_media(text) from public,anon;
grant execute on function public.package_iq_media(text) to authenticated;
create policy "Read included Football IQ media" on storage.objects for select to authenticated using(bucket_id='training-media' and public.package_iq_media(name));
create function public.package_iq_lessons(athlete uuid) returns setof public.training_resources
language plpgsql stable security definer set search_path='' as $$
declare r public.training_resources;
begin
 if not public.can_view_athlete(athlete) then return; end if;
 for r in select t.* from public.training_resources t where public.package_iq_matches(athlete,t.id) order by t.created_at desc loop
  r.review_notes:=''; r.reviewed_by:=null; r.reviewed_at:=null; return next r;
 end loop;
end $$;
revoke all on function public.package_iq_lessons(uuid) from public,anon;
grant execute on function public.package_iq_lessons(uuid) to authenticated;
create or replace function public.profile_lesson_quizzes(athlete uuid) returns table(resource_id uuid) language sql stable security definer set search_path='' as $$
 select r.id from public.athlete_training_plan(athlete) r join public.lesson_quiz_releases q on q.resource_id=r.id where r.review_stage='approved'
 union select r.id from public.package_iq_lessons(athlete) r
$$;
alter function public.lesson_quiz_roster(uuid) rename to assigned_quiz_roster;
revoke all on function public.assigned_quiz_roster(uuid) from public,anon,authenticated;
create function public.lesson_quiz_roster(lesson uuid) returns table(profile_id uuid,nickname text,watched boolean) language sql stable security definer set search_path='' as $$
 select * from public.assigned_quiz_roster(lesson)
 union select p.id,p.nickname,exists(select 1 from public.lesson_video_completions v where v.profile_id=p.id and v.resource_id=lesson)
 from public.player_profiles p where public.operational_staff_eligible(auth.uid(),p.id) and public.package_iq_matches(p.id,lesson)
 order by 2,1
$$;
revoke all on function public.lesson_quiz_roster(uuid) from public,anon;
grant execute on function public.lesson_quiz_roster(uuid) to authenticated;
