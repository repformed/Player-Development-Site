-- Isolated adult staging only. Only the fictional parent submits, never a sibling.
begin;
do $$ begin
 if (select count(*) from public.showcase_profiles)<>4 or exists(select from public.family_minor_profiles)
 or (select count(*) from public.account_roles where role='owner')<>1
 or not exists(select from public.showcase_profiles where id='90000000-0000-4000-8000-000000000013' )
 then raise exception 'Unexpected staging fixtures';end if;
end $$;

create or replace function public.can_submit_athlete_video(target_profile uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.player_profiles p
 join public.member_training_access a on a.account_id=p.owner_id and a.video_review_enabled
 join public.account_roles coach on coach.user_id=a.review_coach_id and coach.role='owner'
 join public.showcase_profiles s on s.id=p.id and s.owner_id=p.owner_id
 where p.id=target_profile and p.age_group='18+' and p.owner_id=auth.uid()
 and public.current_account_role()='parent' and public.family_progress_package(p.id)='Elite'
 and not exists(select from public.family_minor_profiles m where m.profile_id=p.id)
 and public.can_view_athlete(p.id) and not public.account_is_closing(p.owner_id))
$$;

insert into public.member_training_access(account_id,video_review_enabled,review_coach_id,updated_by)
select (select owner_id from public.showcase_profiles where id='90000000-0000-4000-8000-000000000013'),true,user_id,user_id
from public.account_roles where role='owner';

-- Use the lesson the parent actually opened. Do not grant IQ resources to a whole family.
do $change$
declare d text; sig regprocedure; old_check text; new_check text;
begin
 foreach sig in array array['public.begin_athlete_video(uuid,uuid,uuid,text,bigint,numeric)'::regprocedure,
 'public.finish_athlete_video(uuid)'::regprocedure] loop
 d:=pg_get_functiondef(sig);
 old_check:=case when d like '%begin_athlete_video(%' then 'public.training_matches_athlete(target_profile,training_id)'
 else 'public.training_matches_athlete(v.profile_id,v.resource_id)' end;
 new_check:=replace(old_check,'training_matches_athlete','package_iq_matches');
 if strpos(d,old_check)=0 then raise exception 'Review changed upload function';end if;
 execute replace(d,old_check,'('||old_check||' or '||new_check||')');
 end loop;
end $change$;

-- Reserve at most two monthly corrections, including pending clips. Reusing an upload ID is free.
create function paid_iq_staging.check_elite_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.profile_id::text,1111));
 if (select count(*) from public.review_services s where s.profile_id=new.profile_id
 and s.state<>'cancelled' and s.created_at>=date_trunc('month',now() at time zone 'America/Chicago') at time zone 'America/Chicago')>=2
 then raise exception 'Monthly review limit reached';end if;
 return new;
end $$;
revoke all on function paid_iq_staging.check_elite_limit() from public,anon,authenticated,service_role;
create trigger fictional_limit_elite before insert on public.athlete_video_reviews
 for each row execute function paid_iq_staging.check_elite_limit();

grant select on public.athlete_video_reviews to authenticated;
grant execute on function public.begin_athlete_video(uuid,uuid,uuid,text,bigint,numeric),
 public.finish_athlete_video(uuid),public.can_view_athlete_video(uuid),public.delete_athlete_video(uuid),
 public.start_drill_review(uuid,integer),public.save_athlete_video_feedback(uuid,text,integer),
 public.review_service_desk() to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('athlete-review-videos','athlete-review-videos',false,41943040,array['video/mp4','video/quicktime','video/webm']);
create policy "Upload reserved private athlete video" on storage.objects for insert to authenticated with check(bucket_id='athlete-review-videos' and exists(select 1 from public.athlete_video_reviews v where v.asset_path=name and v.submitted_by=auth.uid() and v.status='uploading' and public.can_submit_athlete_video(v.profile_id)));
create policy "Read authorized private athlete video" on storage.objects for select to authenticated using(bucket_id='athlete-review-videos' and exists(select 1 from public.athlete_video_reviews v where v.asset_path=name and public.can_view_athlete_video(v.id)));
create policy "Family removes private athlete video" on storage.objects for delete to authenticated using(bucket_id='athlete-review-videos' and exists(select 1 from public.athlete_video_reviews v where v.asset_path=name and public.can_view_athlete(v.profile_id) and (v.account_id=auth.uid() or v.submitted_by=auth.uid())));
commit;
