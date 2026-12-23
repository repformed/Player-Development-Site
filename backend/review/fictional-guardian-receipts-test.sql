-- Local isolated test only. Run via fictional-guardian-local.mjs.
begin;
do $test$
declare
 p uuid:='90000000-0000-4000-8000-000000000013';
 parent uuid; foreign_parent uuid; receipt uuid:=gen_random_uuid();
 version_name text:='fictional-review-v1'; expiry timestamptz:=now()+interval '1 day';
begin
 select owner_id into strict parent from public.player_profiles where id=p and age_group='18+';
 select owner_id into strict foreign_parent from public.player_profiles where nickname='Fixture 0' and owner_id<>parent;
 if public.delivery_recipient(p) is distinct from parent or not public.child_access_ready(p) then raise exception 'adult regression';end if;
 if exists(select from public.profile_settings where under18_enabled or child_self_access_enabled) then raise exception 'gates';end if;
 if exists(select from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,
 'paid_iq_staging.record_verified_guardian(uuid,uuid,uuid,text,timestamptz,timestamptz,boolean,boolean)','EXECUTE')) then raise exception 'approval privilege';end if;
 update public.player_profiles set age_group='8–12',guardian_confirmed=true where id=p;
 insert into public.family_minor_profiles(profile_id) values(p) on conflict do nothing;
 begin
  perform paid_iq_staging.record_verified_guardian(p,foreign_parent,receipt,version_name,now(),expiry,true,true);
  raise exception 'wrong owner';
 exception when raise_exception then if sqlerrm<>'Review owner mismatch' then raise;end if;end;
 perform paid_iq_staging.record_verified_guardian(p,parent,receipt,version_name,now()-interval '1 hour',expiry,true,false);
 if not paid_iq_staging.guardian_permission(p,'login') or paid_iq_staging.guardian_permission(p,'updates')
 or paid_iq_staging.guardian_permission(p,'unknown') then raise exception 'scope';end if;
 begin
  perform paid_iq_staging.record_verified_guardian(p,parent,receipt,version_name,now(),expiry,true,true);
  raise exception 'replay';
 exception when unique_violation then null;end;
 perform paid_iq_staging.record_verified_guardian(p,parent,gen_random_uuid(),version_name,now()-interval '5 minutes',expiry,false,true);
 if paid_iq_staging.guardian_permission(p,'login') or not paid_iq_staging.guardian_permission(p,'updates')
 or public.child_access_ready(p) or public.delivery_recipient(p) is not null then raise exception 'gates bypassed';end if;
 update paid_iq_staging.guardian_scope set valid_until=now() where profile_id=p;
 if paid_iq_staging.guardian_permission(p,'updates') then raise exception 'expiry';end if;
 update paid_iq_staging.guardian_scope set valid_until=expiry where profile_id=p;
 update public.profile_settings set under18_enabled=true,child_self_access_enabled=true;
 if public.delivery_recipient(p) is distinct from parent or public.child_access_ready(p) then raise exception 'updates only';end if;
 perform paid_iq_staging.record_verified_guardian(p,parent,gen_random_uuid(),version_name,now()-interval '3 minutes',expiry,true,true);
 if not public.child_access_ready(p) or public.delivery_recipient(p) is distinct from parent then raise exception 'scoped access';end if;
 perform set_config('request.jwt.claim.sub',parent::text,true);
 set local role authenticated;
 if not public.withdraw_fictional_child_access(p) then raise exception 'withdrawal';end if;
 reset role;
 if paid_iq_staging.guardian_permission(p,'updates') or paid_iq_staging.guardian_permission(p,'login') or public.delivery_recipient(p) is not null or public.child_access_ready(p) then raise exception 'revocation';end if;
 begin
  perform paid_iq_staging.record_verified_guardian(p,parent,gen_random_uuid(),version_name,now()-interval '1 minute',expiry,true,true);
  raise exception 'stale reinstatement';
 exception when raise_exception then if sqlerrm<>'Stale review' then raise;end if;end;
end $test$;
select 'guardian receipt checks passed' as result;
rollback;
