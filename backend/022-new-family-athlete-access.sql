create or replace function public.initialize_family_athlete_access()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.member_accounts where user_id=new.owner_id and account_type='parent') then
    insert into public.delivery_athlete_settings(profile_id,state)
    values(new.id,'paused') on conflict(profile_id) do nothing;
  end if;
  return new;
end
$$;
revoke all on function public.initialize_family_athlete_access() from public, anon, authenticated;
create trigger initialize_family_athlete_access after insert on public.player_profiles
for each row execute function public.initialize_family_athlete_access();
