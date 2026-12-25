-- Staging only. A path can be published or abandoned, never both.
lock table paid_iq_staging.video_slots in share row exclusive mode;
create table paid_iq_staging.clip_history (
  path text primary key, abandoned boolean not null
);
alter table paid_iq_staging.clip_history enable row level security;
revoke all on paid_iq_staging.clip_history from public, anon, authenticated, service_role;
-- Protect all pre-existing objects as well as both catalog revisions.
insert into paid_iq_staging.clip_history
select name,false from storage.objects where bucket_id='course-video-slots'
union select object_path,false from paid_iq_staging.video_slots where object_path is not null
union select previous_path,false from paid_iq_staging.video_slots where previous_path is not null;

create function paid_iq_staging.remember_clip() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare candidate text;
begin
 foreach candidate in array array[new.object_path,new.previous_path] loop
   if candidate is null then continue; end if;
   insert into paid_iq_staging.clip_history as h values(candidate,false)
     on conflict(path) do update set abandoned=false where not h.abandoned;
   if not found then raise exception 'Upload canceled'; end if;
 end loop;
 return new;
end $fn$;
revoke all on function paid_iq_staging.remember_clip() from public,anon,authenticated,service_role;
create trigger remember_clip before insert or update of object_path, previous_path
on paid_iq_staging.video_slots for each row execute function paid_iq_staging.remember_clip();

create function public.fictional_abandon_clip(candidate text) returns boolean
language plpgsql security definer set search_path='' as $fn$
begin
 if public.current_account_role() is distinct from 'owner'
 or public.account_is_closing(auth.uid()) is not false
 or not exists(select from auth.users where id=auth.uid() and email='stage-owner@repformed-fixture.invalid')
 or not exists(select from storage.objects where bucket_id='course-video-slots'
   and name=candidate and owner_id=auth.uid()::text
   and candidate ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.]mp4$'))
 then return false;end if;
 insert into paid_iq_staging.clip_history as h values(candidate,true)
 on conflict(path) do update set abandoned=true where h.abandoned;
 return found;
end $fn$;
create function public.fictional_abandoned_clip(candidate text) returns boolean
language sql stable security definer set search_path='' as $fn$
 select public.current_account_role()='owner' and not public.account_is_closing(auth.uid())
 and candidate ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}[.]mp4$')
 and exists(select from paid_iq_staging.clip_history where path=candidate and abandoned)
$fn$;
revoke all on function public.fictional_abandon_clip(text),public.fictional_abandoned_clip(text) from public,anon,service_role;
grant execute on function public.fictional_abandon_clip(text),public.fictional_abandoned_clip(text) to authenticated;
create policy "Discard canceled fictional uploads" on storage.objects for delete to authenticated
using (bucket_id='course-video-slots' and owner_id=auth.uid()::text and public.fictional_abandoned_clip(name));
