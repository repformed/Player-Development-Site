-- Only for the fictional checkout service. Keep neutral demo profiles valid.
create function paid_iq_staging.require_position_for_plan()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='fictional_pending_checkout' then
   if new.retired_at is null and new.plan in ('Position Development','Elite Coaching') then
     perform 1 from public.player_profiles p
      where p.id=new.profile_id and p.owner_id=new.parent_id
      and p.position is not null and p.position<>'Explore all positions' for share;
     if not found then raise exception 'Choose a football position before checkout' using errcode='23514'; end if;
   end if;
 elsif new.position is null or new.position='Explore all positions' then
   if exists(select from public.fictional_pending_checkout c where c.profile_id=new.id
     and c.retired_at is null and c.plan in ('Position Development','Elite Coaching'))
   then raise exception 'This plan needs a football position' using errcode='23514';end if;
 end if;
 return new;
end$$;
revoke all on function paid_iq_staging.require_position_for_plan() from public,anon,authenticated;
create trigger enforce_checkout_position before insert or update of profile_id,parent_id,plan,retired_at
 on public.fictional_pending_checkout for each row execute function paid_iq_staging.require_position_for_plan();
create trigger protect_checkout_position before update of position on public.player_profiles
 for each row when (old.position is distinct from new.position)
 execute function paid_iq_staging.require_position_for_plan();
