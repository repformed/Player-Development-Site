-- Only the owning parent may inspect status. Never expose identity evidence or issue consent.
create function public.fictional_family_permissions(athlete uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
   'status',case when p.age_group='18+' and not exists(select from public.family_minor_profiles f where f.profile_id=p.id) then 'adult'
    when a.profile_id is null then 'unverified'
    when a.revoked_at is not null then 'withdrawn'
    when a.valid_until<=now() then 'expired'
    when paid_iq_staging.guardian_permission(p.id,'login') or paid_iq_staging.guardian_permission(p.id,'updates') then 'verified'
    else 'unverified' end,
   'login',paid_iq_staging.guardian_permission(p.id,'login'),
   'updates',paid_iq_staging.guardian_permission(p.id,'updates'),
   'can_withdraw',a.profile_id is not null and a.revoked_at is null,
   'expires',a.valid_until)
 from public.player_profiles p
 left join paid_iq_staging.guardian_scope a on a.profile_id=p.id and a.parent_id=auth.uid()
 where p.id=athlete and p.owner_id=auth.uid() and public.current_account_role()='parent'
 and not public.account_is_closing(p.owner_id)
$$;
revoke all on function public.fictional_family_permissions(uuid) from public,anon,service_role;
grant execute on function public.fictional_family_permissions(uuid) to authenticated;
notify pgrst,'reload schema';
