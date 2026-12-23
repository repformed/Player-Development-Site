-- Backend boundary only. No identity provider or browser can mint approvals here.
-- Only opaque, unique provider event IDs may be stored. Never send identity documents.
alter table paid_iq_staging.guardian_scope add column parent_updates boolean not null default false;
create table paid_iq_staging.used_guardian_events(
 event_id uuid primary key, received_at timestamptz not null default now()
);
alter table paid_iq_staging.used_guardian_events enable row level security;
alter table paid_iq_staging.guardian_scope add column receipt_id uuid unique references paid_iq_staging.used_guardian_events(event_id);
revoke all on paid_iq_staging.used_guardian_events from public,anon,authenticated,service_role;

create function paid_iq_staging.record_verified_guardian(
 athlete uuid, guardian uuid, event_id uuid, notice text, verified timestamptz,
 expires timestamptz, allow_login boolean, allow_updates boolean
) returns void language plpgsql security definer set search_path='' as $$
begin
 if event_id is null or notice is distinct from 'fictional-review-v1'
 or verified is null or not isfinite(verified) or verified>now()
 or expires is null or not isfinite(expires) or expires<=now()
 or allow_login is null or allow_updates is null or not (allow_login or allow_updates)
 then raise exception 'Invalid review';end if;
 perform 1 from public.player_profiles p join public.member_accounts m on p.owner_id=m.user_id
 join auth.users u on u.id=m.user_id
 where p.id=athlete and p.owner_id=guardian and p.guardian_confirmed and p.age_group<>'18+'
 and m.account_type='parent' and u.email_confirmed_at is not null
 and split_part(u.email,'@',2)='repformed-fixture.invalid'
 and not public.account_is_closing(guardian)
 and not exists(select from public.guardian_managed_athletes where user_id=guardian)
 and exists(select from public.family_minor_profiles where profile_id=athlete)
 for update of p;
 if not found then raise exception 'Review owner mismatch';end if;
 perform 1 from paid_iq_staging.guardian_scope where profile_id=athlete for update;
 if exists(select from paid_iq_staging.guardian_scope where profile_id=athlete
 and greatest(verified_at,revoked_at)>=verified)
 or exists(select from public.guardian_access_reviews where profile_id=athlete and verified_at>=verified)
 then raise exception 'Stale review';end if;
 insert into paid_iq_staging.used_guardian_events(event_id) values(event_id);
 insert into public.guardian_access_reviews(profile_id,verified_at,verification_reference)
 values(athlete,verified,event_id::text) on conflict(profile_id) do update
 set verified_at=excluded.verified_at,verification_reference=excluded.verification_reference;
 insert into paid_iq_staging.guardian_scope(profile_id,parent_id,notice_version,verified_at,valid_until,child_login,parent_updates,receipt_id)
 values(athlete,guardian,notice,verified,expires,allow_login,allow_updates,event_id)
 on conflict(profile_id) do update set parent_id=excluded.parent_id,notice_version=excluded.notice_version,
 verified_at=excluded.verified_at,valid_until=excluded.valid_until,revoked_at=null,
 receipt_id=excluded.receipt_id,child_login=excluded.child_login,parent_updates=excluded.parent_updates;
end $$;
revoke all on function paid_iq_staging.record_verified_guardian(uuid,uuid,uuid,text,timestamptz,timestamptz,boolean,boolean)
 from public,anon,authenticated,service_role;

create function paid_iq_staging.guardian_permission(athlete uuid, purpose text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.player_profiles p
 join public.guardian_access_reviews g on g.profile_id=p.id
 join paid_iq_staging.guardian_scope a on a.profile_id=p.id and a.parent_id=p.owner_id
 join paid_iq_staging.used_guardian_events e on e.event_id=a.receipt_id and e.event_id::text=g.verification_reference
 join public.member_accounts m on m.user_id=p.owner_id and m.account_type='parent'
 join auth.users u on u.id=p.owner_id and u.email_confirmed_at is not null
 where p.id=athlete and p.guardian_confirmed and a.notice_version='fictional-review-v1'
 and split_part(u.email,'@',2)='repformed-fixture.invalid'
 and not exists(select from public.guardian_managed_athletes where user_id=p.owner_id)
 and not public.account_is_closing(p.owner_id) and a.revoked_at is null
 and a.verified_at=g.verified_at and a.verified_at<=now() and now()<a.valid_until
 and case purpose when 'login' then a.child_login when 'updates' then a.parent_updates else false end)
$$;
revoke all on function paid_iq_staging.guardian_permission(uuid,text) from public,anon,authenticated,service_role;

create or replace function public.child_access_ready(target_profile uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((p.age_group='18+' and not exists(select from public.family_minor_profiles m where m.profile_id=p.id))
 or (s.under18_enabled and s.child_self_access_enabled and paid_iq_staging.guardian_permission(p.id,'login')),false)
 from public.player_profiles p cross join public.profile_settings s where p.id=target_profile
$$;

create or replace function public.delivery_recipient(target_profile uuid) returns uuid
language sql stable security definer set search_path='' as $$
 select p.owner_id from public.player_profiles p join public.member_accounts a on a.user_id=p.owner_id join auth.users u on u.id=p.owner_id
 where p.id=target_profile and u.email_confirmed_at is not null and not public.account_is_closing(p.owner_id)
 and not exists(select from public.guardian_managed_athletes g where g.user_id=p.owner_id)
 and ((p.age_group='18+' and not exists(select from public.family_minor_profiles m where m.profile_id=p.id))
 or (exists(select from public.profile_settings where under18_enabled) and paid_iq_staging.guardian_permission(p.id,'updates')))
$$;
create or replace function public.withdraw_fictional_child_access(athlete uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update paid_iq_staging.guardian_scope a set revoked_at=now(),child_login=false,parent_updates=false
 where a.profile_id=athlete and a.parent_id=auth.uid() and a.revoked_at is null
 and exists(select from public.player_profiles p where p.id=athlete and p.owner_id=auth.uid())
 and public.current_account_role()='parent';
 if not found then return false;end if;
 update public.family_athlete_invites set revoked_at=now() where profile_id=athlete and consumed_at is null and revoked_at is null;
 return true;
end $$;
