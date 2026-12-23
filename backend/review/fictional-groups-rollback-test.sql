-- Storage metadata fixture only. All records roll back.
begin;
do $qa$ declare
elite uuid:='90000000-0000-4000-8000-000000000013'; parent uuid; reviewer uuid; learner uuid; lesson uuid;
g uuid:=gen_random_uuid(); clips jsonb; state_json jsonb; clip jsonb; x int:=0;
begin
select owner_id into strict parent from player_profiles where id=elite;
select user_id into strict reviewer from account_roles where role='owner';
select athlete_user_id into strict learner from family_athlete_links where profile_id=elite and revoked_at is null;
select resource_id into strict lesson from fictional_iq.slots where n=1;
select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'training_id',lesson,'media_type','video/mp4','duration_seconds',60,'byte_size',127184)) into clips from generate_series(1,3);
perform set_config('request.jwt.claim.sub',parent::text,true);set local role authenticated;
state_json:=create_review_group(g,elite,clips);
if (state_json->>'total_seconds')::int<>180 then raise exception 'duration';end if;
for clip in select value from jsonb_array_elements(state_json->'clips') loop
 insert into storage.objects(bucket_id,name,metadata) values('athlete-review-videos',clip->>'asset_path','{"size":127184,"mimetype":"video/mp4"}'::jsonb);
 perform finish_athlete_video((clip->>'id')::uuid);
 x:=x+1;
 if x=1 then
  begin perform submit_review_group(g);raise exception 'partial send';exception when raise_exception then if sqlerrm not like 'Upload every reserved clip%' then raise;end if;end;
 end if;
end loop;
state_json:=submit_review_group(g);
if state_json is distinct from submit_review_group(g) then raise exception 'duplicate';end if;
perform set_config('request.jwt.claim.sub',reviewer::text,true);
state_json:=start_review_group(g,(state_json->>'version')::int);
state_json:=save_review_group_feedback(g,'Fictional group feedback',(state_json->>'version')::int);
perform set_config('request.jwt.claim.sub',learner::text,true);
if review_group_detail(g)->>'feedback' is distinct from 'Fictional group feedback' then raise exception 'feedback missing';end if;
perform set_config('request.jwt.claim.sub',parent::text,true);
if review_group_detail(g)->>'state' is distinct from 'delivered' then raise exception 'delivery';end if;
if (athlete_video_state(elite)->>'monthly_remaining')::int is distinct from 1 then raise exception 'wrong first balance';end if;
select jsonb_agg(c||jsonb_build_object('id',gen_random_uuid())) into clips from jsonb_array_elements(clips) c;
g:=gen_random_uuid();
state_json:=create_review_group(g,elite,clips);
for clip in select value from jsonb_array_elements(state_json->'clips') loop
 insert into storage.objects(bucket_id,name,metadata) values('athlete-review-videos',clip->>'asset_path','{"size":127184,"mimetype":"video/mp4"}'::jsonb);
 perform finish_athlete_video((clip->>'id')::uuid);
end loop;
state_json:=submit_review_group(g);
perform set_config('request.jwt.claim.sub',reviewer::text,true);
state_json:=start_review_group(g,(state_json->>'version')::int);
state_json:=save_review_group_feedback(g,'Second fictional correction',(state_json->>'version')::int);
perform set_config('request.jwt.claim.sub',parent::text,true);
if review_group_detail(g)->>'feedback' is distinct from 'Second fictional correction' then raise exception 'second correction';end if;
if (athlete_video_state(elite)->>'monthly_remaining')::int is distinct from 0 or (athlete_video_state(elite)->>'remaining_slots')::int is distinct from 0 then raise exception 'wrong second balance';end if;
begin perform create_review_group(gen_random_uuid(),elite,jsonb_build_array((clips->0)||jsonb_build_object('id',gen_random_uuid())));
raise exception 'third group allowed';
exception when raise_exception then if sqlerrm not like 'Not enough current storage%' and sqlerrm<>'Monthly review limit reached' then raise;end if;end;
reset role;
end $qa$;
select state,jsonb_array_length(group_manifest) clips from review_services where is_grouped;
rollback;
