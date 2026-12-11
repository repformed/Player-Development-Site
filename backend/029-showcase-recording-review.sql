alter table public.showcase_week_one_activity add column owner_feedback text;
create function public.owner_sample_recordings()
returns table(athlete uuid, nickname text, clip text, feedback text)
language sql stable security definer set search_path='' as $$
 select a.profile_id,p.nickname,encode(a.recording,'base64'),a.owner_feedback
 from public.showcase_week_one_activity a join public.player_profiles p on p.id=a.profile_id
 where a.item='recording' and a.recording is not null and public.current_account_role()='owner'
 and not public.account_is_closing(auth.uid()) and not public.account_is_closing(p.owner_id)
 order by p.nickname
$$;
create function public.review_sample_recording(athlete uuid, feedback text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if length(trim(feedback)) between 1 and 1000 and exists(select 1 from public.owner_sample_recordings() r where r.athlete=review_sample_recording.athlete) then
 update public.showcase_week_one_activity set owner_feedback=trim(feedback) where profile_id=athlete and item='recording';
 else raise exception 'Review unavailable'; end if;
end $$;
revoke all on function public.owner_sample_recordings(),public.review_sample_recording(uuid,text) from public,anon;
grant execute on function public.owner_sample_recordings(),public.review_sample_recording(uuid,text) to authenticated;
