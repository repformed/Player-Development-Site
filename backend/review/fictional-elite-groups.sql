-- Fictional adults only. A group counts once, regardless of clip count.
begin;
create or replace function paid_iq_staging.check_elite_limit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.profile_id::text,1111));
 if (select count(*) from public.review_services s where s.profile_id=new.profile_id
 and s.id is distinct from new.review_request_id
 and s.state<>'cancelled' and s.created_at>=date_trunc('month',now() at time zone 'America/Chicago') at time zone 'America/Chicago')>=2
 then raise exception 'Monthly review limit reached';end if;
 return new;
end $$;
do $adapt$
declare sig regprocedure; src text; before_text text;
begin
 foreach sig in array array['public.preview_drill_review_group(uuid,jsonb)'::regprocedure,
 'public.submit_review_group(uuid)'::regprocedure] loop
 src:=pg_get_functiondef(sig);
 before_text:=case when src like '%preview_drill_review_group(%' then 'public.training_matches_athlete(target_profile,drill)'
 else 'public.training_matches_athlete(s.profile_id,v.resource_id)' end;
 if strpos(src,before_text)=0 then raise exception 'Review changed source';end if;
 execute replace(src,before_text,'('||before_text||' or '||replace(before_text,'training_matches_athlete','package_iq_matches')||')');
 end loop;
end $adapt$;
grant execute on function public.review_group_detail(uuid),public.create_review_group(uuid,uuid,jsonb),public.submit_review_group(uuid),public.start_review_group(uuid,integer),public.save_review_group_feedback(uuid,text,integer),public.delete_review_group(uuid) to authenticated;
update public.review_group_settings set enabled=true where singleton;
commit;
