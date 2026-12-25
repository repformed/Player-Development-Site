-- Fictional staging. Files stay private, and assignments never rewrite grades.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('course-video-slots','course-video-slots',false,52428800,array['video/mp4']);

create table paid_iq_staging.video_slots(
 track text not null, unit int not null, title text not null, resource uuid unique references public.training_resources(id),
 object_path text unique, previous_path text, revision int not null default 0,
 changed_at timestamptz, changed_by uuid,
 primary key(track,unit),
 check ((track='Football IQ' and resource is not null and unit between 1 and 48)
 or (track<>'Football IQ' and resource is null and unit between 1 and 12))
);
alter table paid_iq_staging.video_slots enable row level security;
revoke all on paid_iq_staging.video_slots from public,anon,authenticated;
insert into paid_iq_staging.video_slots(track,unit,title,resource)
select 'Football IQ',c.ordinal,r.content->>'title',c.resource_id
from paid_iq_staging.curriculum c join public.training_resources r on c.resource_id=r.id;
insert into paid_iq_staging.video_slots(track,unit,title)
select track,unit,title from paid_iq_staging.practice_units where track in
('Quarterback','Running back','Tight end','Offensive line','Wide receiver','Defensive line','Linebacker','Safety','Cornerback','Kicker','Punter','Long snapper','Skill movement','Line movement');
do $$begin
 if (select count(*) from paid_iq_staging.video_slots)<>216 then raise exception 'Incomplete slot catalog';end if;
end$$;

create function public.fictional_video_catalog() returns table(track text,unit integer,title text,revision integer,object_path text,can_restore boolean)
language sql stable security definer set search_path='' as $$
 select v.track,v.unit,v.title,v.revision,v.object_path,v.previous_path is not null
 from paid_iq_staging.video_slots v where public.current_account_role()='owner'
 and not public.account_is_closing(auth.uid()) order by v.track,v.unit
$$;

create function public.fictional_video_set(chosen_track text,chosen_unit integer,expected_revision integer,operation text,uploaded text)
returns integer language plpgsql security definer set search_path='' as $$
declare slot paid_iq_staging.video_slots; next_path text;
begin
 if public.current_account_role() is distinct from 'owner' or public.account_is_closing(auth.uid()) is not false
 then raise exception 'Owner required';end if;
 select * into strict slot from paid_iq_staging.video_slots where track=chosen_track and unit=chosen_unit for update;
 if slot.revision is distinct from expected_revision then raise exception 'Refresh the catalog';end if;
 if operation='publish' and uploaded is not null and uploaded ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.]mp4$')
 then next_path:=uploaded;
 elsif operation='restore' and slot.previous_path is not null and uploaded is null then next_path:=slot.previous_path;
 elsif operation='remove' and slot.object_path is not null and uploaded is null then next_path:=null;
 else raise exception 'Invalid slot change';end if;
 if next_path is not null and not exists(select from storage.objects o where o.bucket_id='course-video-slots'
 and o.name=next_path and o.metadata->>'mimetype'='video/mp4' and (o.metadata->>'size')::bigint between 1 and 52428800)
 then raise exception 'Video not ready';end if;
 update paid_iq_staging.video_slots set object_path=next_path,previous_path=slot.object_path,revision=slot.revision+1,
 changed_at=now(),changed_by=auth.uid() where track=chosen_track and unit=chosen_unit;
 return slot.revision+1;
end$$;

create function public.fictional_video_access(target uuid) returns table(track text,unit integer,resource uuid,object_path text)
language plpgsql stable security definer set search_path='' as $$
begin
 if public.can_view_athlete(target) is not true or not exists(select from public.player_profiles p
 where p.id=target and p.age_group='18+' and not exists(select from public.family_minor_profiles where profile_id=p.id))
 then return;end if;
 if not exists(select from paid_iq_staging.video_slots v where v.object_path is not null) then return;end if;
 return query with drills as materialized (select distinct c.track,1+(c.wk-1)%12 as unit from public.fictional_practice_cards(target) c)
 select v.track,v.unit,v.resource,v.object_path from paid_iq_staging.video_slots v
 where v.object_path is not null and
 case when v.resource is not null then fictional_iq.open_slot(target,v.resource,now())
 else (v.track,v.unit) in (select d.track,d.unit from drills d) end;
end$$;

create function public.fictional_video_read(requested text) returns boolean
language sql stable security definer set search_path='' as $$
 select case when public.current_account_role()='owner' and not public.account_is_closing(auth.uid()) then true
 else exists(select from public.player_profiles p cross join lateral public.fictional_video_access(p.id) v
 where (p.owner_id=auth.uid() or exists(select from public.family_athlete_links l where l.profile_id=p.id and l.athlete_user_id=auth.uid() and l.revoked_at is null))
 and v.object_path=requested) end
$$;
revoke all on function public.fictional_video_set(text,int,int,text,text),public.fictional_video_catalog(),public.fictional_video_read(text),public.fictional_video_access(uuid) from public,anon;
grant execute on function public.fictional_video_set(text,int,int,text,text),public.fictional_video_catalog(),public.fictional_video_read(text),public.fictional_video_access(uuid) to authenticated;
create policy "Owner stages course clips" on storage.objects for insert to authenticated with check (
 bucket_id='course-video-slots' and public.current_account_role()='owner' and not public.account_is_closing(auth.uid())
 and name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.]mp4$'));
create policy "Read assigned course clips" on storage.objects for select to authenticated using (
 case when bucket_id='course-video-slots' then public.fictional_video_read(name) else false end);

