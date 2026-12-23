-- Isolated staging only. The edge function authenticates the parent and checks
-- its allowlist before calling this predicate. No browser access or table grants.
begin;
create or replace function public.fictional_checkout_eligible(buyer uuid, athlete uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from public.player_profiles p
  join public.member_accounts m on m.user_id=p.owner_id and m.account_type='parent'
  join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
  join public.delivery_athlete_settings a on a.profile_id=p.id
    and a.state='paused' and a.package_id is null
  join public.family_athlete_links l on l.profile_id=p.id
    and l.revoked_at is null and l.athlete_user_id<>buyer
  -- Match the prerequisites for recording progress before opening a payment page.
  join public.member_accounts learner on learner.user_id=l.athlete_user_id and learner.account_type='adult'
  join public.account_roles ar on ar.user_id=l.athlete_user_id and ar.role='athlete'
  join public.family_athlete_controls ctl on ctl.profile_id=p.id and ctl.self_recording_allowed
  where p.id=athlete and p.owner_id=buyer and p.age_group='18+'
    and not exists(select from public.family_minor_profiles minor where minor.profile_id=p.id)
    and not exists(select from public.showcase_profiles s where s.id=p.id)
 );
$$;
revoke all on function public.fictional_checkout_eligible(uuid,uuid) from public,anon,authenticated;
grant execute on function public.fictional_checkout_eligible(uuid,uuid) to service_role;
commit;
