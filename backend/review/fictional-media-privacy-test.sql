begin;
do $test$
declare p uuid:='90000000-0000-4000-8000-000000000013'; owner_user uuid; other uuid; learner uuid; lesson uuid; path text; oldpath text;
begin
 select owner_id into strict owner_user from public.player_profiles where id=p and age_group='18+';
 select owner_id into strict other from public.player_profiles where nickname='Fixture 0' and owner_id<>owner_user;
 select athlete_user_id into strict learner from public.family_athlete_links where profile_id=p and revoked_at is null;
 select resource_id into strict lesson from fictional_iq.slots where n=1;
 path:=p::text||'/'||lesson::text||'/'||gen_random_uuid()::text;
 oldpath:=p::text||'/'||lesson::text||'/'||gen_random_uuid()::text;
 if not public.child_access_ready(p) or exists(select from public.family_minor_profiles) then raise exception 'fixture'; end if;
 if has_table_privilege('authenticated','paid_iq_staging.guardian_scope','INSERT') or has_function_privilege('anon','public.withdraw_fictional_child_access(uuid)','EXECUTE') then raise exception 'privileges';end if;
 insert into public.guardian_access_reviews values(p,now(),'fictional-test-reference');
 insert into paid_iq_staging.guardian_scope(profile_id,parent_id,notice_version,verified_at,valid_until,child_login) values(p,owner_user,'qa',now(),now()+interval '1 day',true);
 perform set_config('request.jwt.claim.sub',other::text,true);set local role authenticated;
 if public.withdraw_fictional_child_access(p) then raise exception 'foreign withdrawal';end if;
 perform set_config('request.jwt.claim.sub',owner_user::text,true);
 if not public.withdraw_fictional_child_access(p) or public.withdraw_fictional_child_access(p) then raise exception 'revoke once';end if;
 reset role;
 if exists(select from paid_iq_staging.guardian_scope where profile_id=p and (revoked_at is null or child_login)) then raise exception 'still active';end if;
 insert into storage.objects(bucket_id,name,created_at) values('family-practice-clips',oldpath,now()-interval '30 days');
 if not exists(select from paid_iq_staging.media_cleanup_due where name=oldpath) then raise exception 'missing cleanup';end if;
 set local role authenticated;
 insert into storage.objects(bucket_id,name) values('family-practice-clips',path);
 if not exists(select from storage.objects where name=path) or exists(select from storage.objects where name=oldpath) then raise exception 'window';end if;
 perform set_config('request.jwt.claim.sub',other::text,true);
 if exists(select from storage.objects where name=path) or public.fictional_adult_media('family-practice-clips',path) then raise exception 'foreign family'; end if;
 perform set_config('request.jwt.claim.sub',learner::text,true);
 if exists(select from storage.objects where name=path) or public.fictional_adult_media('family-practice-clips',path) then raise exception 'athlete'; end if;
 reset role;
 begin
  delete from public.player_profiles where id=p;
  raise exception 'unguarded profile removal';
 exception when raise_exception then
  if sqlerrm not like 'Remove saved family clips%' then raise;end if;
 end;
end $test$;
select 'privacy checks passed' as result;
rollback;
