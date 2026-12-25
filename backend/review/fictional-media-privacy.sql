-- Private fictional staging only. Never switches on youth enrollment.
do $$ begin
 if exists(select from public.profile_settings where under18_enabled or child_self_access_enabled)
 or exists(select from public.family_minor_profiles) or exists(select from public.guardian_access_reviews)
 or (select count(*) from public.showcase_profiles)<>4
 or not exists(select from public.player_profiles where nickname='Fictional hosted checkout QA' and age_group='18+')
 or exists(select from storage.objects where bucket_id in ('athlete-review-videos','family-practice-clips'))
 then raise exception 'Expected isolated adult fixtures and empty media buckets'; end if;
end $$;

-- Only a trusted verifier may supply an approval. Never accept a browser checkbox.
create table paid_iq_staging.guardian_scope (
 profile_id uuid primary key references public.guardian_access_reviews(profile_id) on delete cascade,
 parent_id uuid not null references auth.users(id) on delete cascade,
 notice_version text not null check(length(trim(notice_version)) between 1 and 80),
 verified_at timestamptz not null,
 valid_until timestamptz not null check(isfinite(valid_until) and valid_until>verified_at),
 revoked_at timestamptz,
 child_login boolean not null default false,
 check(isfinite(verified_at))
);
alter table paid_iq_staging.guardian_scope enable row level security;
revoke all on paid_iq_staging.guardian_scope from public,anon,authenticated,service_role;

create or replace function public.child_access_ready(target_profile uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((p.age_group='18+' and not exists(select from public.family_minor_profiles m where m.profile_id=p.id))
 or (s.under18_enabled and s.child_self_access_enabled and exists(
  select from public.guardian_access_reviews g join paid_iq_staging.guardian_scope a using(profile_id)
  join public.member_accounts m on m.user_id=a.parent_id and m.account_type='parent'
  where g.profile_id=p.id and a.parent_id=p.owner_id and a.child_login and a.revoked_at is null
  and a.verified_at=g.verified_at and a.verified_at<=now() and now()<a.valid_until
  and not public.account_is_closing(a.parent_id))),false)
 from public.player_profiles p cross join public.profile_settings s where p.id=target_profile
$$;
revoke all on function public.child_access_ready(uuid) from public,anon,authenticated;

-- Revoke the current approval. Existing sessions must recheck eligibility on protected reads.
create function public.withdraw_fictional_child_access(athlete uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update paid_iq_staging.guardian_scope a set revoked_at=now(),child_login=false
 where a.profile_id=athlete and a.parent_id=auth.uid() and a.revoked_at is null
 and exists(select from public.player_profiles p where p.id=athlete and p.owner_id=auth.uid())
 and public.current_account_role()='parent';
 if not found then return false;end if;
 update public.family_athlete_invites set revoked_at=now() where profile_id=athlete and consumed_at is null and revoked_at is null;
 return true;
end $$;
revoke all on function public.withdraw_fictional_child_access(uuid) from public,anon;
grant execute on function public.withdraw_fictional_child_access(uuid) to authenticated;

-- Keep both kinds of video adult-only even if child login is later approved.
create function public.fictional_adult_media(bucket text,object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.player_profiles p
 where p.age_group='18+' and not exists(select from public.family_minor_profiles f where f.profile_id=p.id)
 and not public.account_is_closing(p.owner_id)
 and case bucket
 when 'family-practice-clips' then p.id::text=split_part(object_name,'/',1) and p.owner_id=auth.uid()
 and public.current_account_role()='parent' and public.family_clip_allowed(object_name)
 when 'athlete-review-videos' then exists(select from public.athlete_video_reviews v
 where v.profile_id=p.id and v.asset_path=object_name and (v.submitted_by=auth.uid() or public.can_view_athlete_video(v.id)))
 else false end)
$$;
revoke all on function public.fictional_adult_media(text,text) from public,anon;
grant execute on function public.fictional_adult_media(text,text) to authenticated;

-- Pilot access window only. Deletion is a separate, verified Storage API operation.
create policy "Adult media write boundary" on storage.objects as restrictive for insert to authenticated
 with check(bucket_id not in ('family-practice-clips','athlete-review-videos') or public.fictional_adult_media(bucket_id,name));
create policy "Adult media playback boundary" on storage.objects as restrictive for select to authenticated
 using(bucket_id not in ('family-practice-clips','athlete-review-videos') or
 (created_at>now()-interval '30 days' and public.fictional_adult_media(bucket_id,name)));
create policy "Parent removes own family clip" on storage.objects for delete to authenticated
 using(bucket_id='family-practice-clips' and public.fictional_adult_media(bucket_id,name));
create view paid_iq_staging.media_cleanup_due with(security_invoker=true) as
 select id,bucket_id,name,created_at from storage.objects
 where bucket_id in ('family-practice-clips','athlete-review-videos') and created_at<=now()-interval '30 days';
revoke all on paid_iq_staging.media_cleanup_due from public,anon,authenticated,service_role;

create or replace function public.require_video_cleanup_before_profile_delete() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.athlete_video_reviews v where v.profile_id=old.id) then
  raise exception 'Delete this athlete’s video reviews before removing their profile or member data.';
 end if;
 if exists(select from storage.objects o where o.bucket_id='family-practice-clips' and split_part(o.name,'/',1)=old.id::text) then
  raise exception 'Remove saved family clips before deleting this profile. Contact support for expired clips.';
 end if;
 return old;
end $$;
notify pgrst,'reload schema';
