create table public.showcase_week_one_activity (
  profile_id uuid not null references public.showcase_profiles(id) on delete cascade,
  item text not null,
  finished_at timestamptz not null default now(),
  recording bytea,
  primary key(profile_id,item)
);
alter table public.showcase_week_one_activity enable row level security;
revoke all on public.showcase_week_one_activity from public,anon,authenticated;

create function public.showcase_week_one(athlete uuid)
returns table(item text,title text,kind text,finished_at timestamptz)
language sql stable security definer set search_path='' as $$
  select v.item,v.title,v.kind,a.finished_at from public.showcase_profiles s
  join public.delivery_client_settings c on c.client_id=s.owner_id and c.state='active'
  join public.delivery_athlete_settings e on e.profile_id=s.id and e.state='active'
  join public.delivery_packages d on d.id=e.package_id
  cross join (values
    ('lateral-steps','Lateral steps','Movement workout',2),
    ('stop-and-balance','Stop and balance','Movement workout',2),
    ('receiver-out','Receiver out route','Position drill',3),
    ('defender-mirror','Defensive back mirror','Position drill',3),
    ('recording','Receiver out route','Sample recording',4)
  ) v(item,title,kind,tier)
  left join public.showcase_week_one_activity a on a.profile_id=s.id and a.item=v.item
  where s.id=athlete and public.can_view_athlete(athlete)
  and array_position(array['Foundation','Fundamentals','Position Development','Elite'],d.title)>=v.tier;
$$;

create function public.complete_showcase_week_one(athlete uuid, activity text, sample text default null)
returns void language plpgsql security definer set search_path='' as $$
declare clip bytea;
begin
  if not exists(select 1 from public.showcase_week_one(athlete) w where w.item=activity) then
    raise exception 'Activity unavailable';
  end if;
  if activity='recording' then
    if sample is null or length(sample)>64000 then raise exception 'Select the supplied practice clip'; end if;
    clip:=decode(sample,'base64');
    if encode(extensions.digest(clip,'sha256'),'hex')<>'30a5aebcae373541eac819702c0b22840340efda7b2aa058fcc1bb299b96da0b' then raise exception 'Select the supplied practice clip'; end if;
  elsif sample is not null then raise exception 'Unexpected attachment';
  end if;
  insert into public.showcase_week_one_activity(profile_id,item,recording) values(athlete,activity,clip)
  on conflict(profile_id,item) do nothing;
end;
$$;
revoke all on function public.showcase_week_one(uuid),public.complete_showcase_week_one(uuid,text,text) from public,anon;
grant execute on function public.showcase_week_one(uuid),public.complete_showcase_week_one(uuid,text,text) to authenticated;
