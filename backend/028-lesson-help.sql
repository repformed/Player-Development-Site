create table public.iq_help_topic_counts(lesson uuid not null references public.training_resources(id), topic text not null, requests bigint not null default 1, primary key(lesson,topic));
alter table public.iq_help_topic_counts enable row level security;
revoke all on public.iq_help_topic_counts from public,anon,authenticated;
create function public.note_iq_help_topic(athlete uuid,lesson uuid,topic text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.can_view_athlete(athlete) or not public.package_iq_matches(athlete,lesson) or not exists(select 1 from public.family_athlete_links f where f.profile_id=athlete and f.athlete_user_id=auth.uid() and f.revoked_at is null) then return; end if;
 if not ((lesson='5e1f91de-75a9-46a6-ad39-6614cbb4c70d' and topic in ('Direction of play','Yard lines','Midfield','Practice example','Other question')) or (lesson='7e5ab1ff-b3a2-43df-9f00-4813375630ad' and topic in ('Counting downs','Line to gain','Distance remaining','Practice example','Other question'))) then return; end if;
 insert into public.iq_help_topic_counts values(lesson,topic,1) on conflict on constraint iq_help_topic_counts_pkey do update set requests=public.iq_help_topic_counts.requests+1;
end $$;
create function public.iq_help_insights() returns table(title text,topic text,requests bigint) language sql stable security definer set search_path='' as $$
select r.content->>'title',c.topic,c.requests from public.iq_help_topic_counts c join public.training_resources r on r.id=c.lesson where public.current_account_role()='owner' and not public.account_is_closing(auth.uid()) order by c.requests desc,1,2 limit 10 $$;
revoke all on function public.note_iq_help_topic(uuid,uuid,text),public.iq_help_insights() from public,anon;
grant execute on function public.note_iq_help_topic(uuid,uuid,text),public.iq_help_insights() to authenticated;