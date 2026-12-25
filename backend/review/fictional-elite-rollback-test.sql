-- Rollback-only SQL fixtures. No actual media transfer or persistent grade changes.
begin;
do $qa$ declare
parent uuid;elite uuid:='90000000-0000-4000-8000-000000000013';sibling uuid:='90000000-0000-4000-8000-000000000012';
other_parent uuid;owner_id_test uuid; learner uuid; review uuid:=gen_random_uuid();lesson uuid;v public.athlete_video_reviews;result jsonb;
begin
select owner_id into strict parent from player_profiles where id=elite;
select user_id into strict owner_id_test from account_roles where role='owner';
select owner_id into strict other_parent from player_profiles where id='90000000-0000-4000-8000-000000000010';
select athlete_user_id into strict learner from family_athlete_links where profile_id=elite and revoked_at is null;
select resource_id into strict lesson from fictional_iq.slots where n=1;
perform set_config('request.jwt.claim.sub',parent::text,true);set local role authenticated;
if not can_submit_athlete_video(elite) or can_submit_athlete_video(sibling) then raise exception 'tier isolation';end if;
v:=begin_athlete_video(review,elite,lesson,'video/mp4',127184,20);
if v.id is distinct from review then raise exception 'reservation';end if;
insert into storage.objects(bucket_id,name,metadata) values('athlete-review-videos',v.asset_path,'{"size":127184,"mimetype":"video/mp4"}'::jsonb);
v:=finish_athlete_video(review);
if v.status<>'queued' then raise exception 'upload';end if;
perform set_config('request.jwt.claim.sub',other_parent::text,true);
if exists(select from athlete_video_reviews where id=review) or exists(select from storage.objects where bucket_id='athlete-review-videos' and name=v.asset_path) then raise exception 'other family';end if;
perform set_config('request.jwt.claim.sub',owner_id_test::text,true);
if not exists(select from athlete_video_reviews where id=review) or not exists(select from storage.objects where bucket_id='athlete-review-videos' and name=v.asset_path) then raise exception 'owner access';end if;
perform start_drill_review(review,v.version);
perform save_athlete_video_feedback(review,'Fictional QA feedback',v.version);
perform set_config('request.jwt.claim.sub',learner::text,true);
if can_submit_athlete_video(elite) or not exists(select from athlete_video_reviews where id=review and feedback='Fictional QA feedback' and status='reviewed') then raise exception 'athlete role';end if;
perform set_config('request.jwt.claim.sub',parent::text,true);
result:=athlete_video_state(elite);
if not exists(select from jsonb_array_elements(result->'reviews') r where r->>'feedback'='Fictional QA feedback') then raise exception 'parent read';end if;
perform begin_athlete_video(gen_random_uuid(),elite,lesson,'video/mp4',127184,20);
begin
perform begin_athlete_video(gen_random_uuid(),elite,lesson,'video/mp4',127184,20);
raise exception 'third allowed';
exception when raise_exception then if sqlerrm<>'Monthly review limit reached' then raise;end if;end;
reset role;
end $qa$;
select state,count(*) from public.review_services group by state;
rollback;
