-- Six stored clips allow two complete sets. Keep the 40 MB file and 300 MB project limits.
begin;
do $migration$
declare src text; sig regprocedure; term text;
begin
 for sig,term in select * from (values
 ('public.preview_drill_review_group(uuid,jsonb)'::regprocedure,'stored_count+count_clips<=5'),
 ('public.begin_athlete_video(uuid,uuid,uuid,text,bigint,numeric)'::regprocedure,')>=5 or'),
 ('public.athlete_video_state(uuid)'::regprocedure,'greatest(0,5-')) v loop
 src:=pg_get_functiondef(sig);
 if strpos(src,term)=0 then raise exception 'Unexpected capacity check %',sig;end if;
 src:=replace(replace(src,term,replace(term,'5','6')),'greatest(0,5-stored_count)','greatest(0,6-stored_count)');
 if term='greatest(0,5-' then
  src:=replace(src,'''remaining_slots'',greatest','''storage_limit'',6,''monthly_remaining'',greatest(0,2-(select count(*) from public.review_services rs where rs.profile_id=target_profile and rs.state<>''cancelled'' and rs.created_at>=date_trunc(''month'',now() at time zone ''America/Chicago'') at time zone ''America/Chicago'')),''remaining_slots'',greatest');
 end if;
 execute src;
 end loop;
end $migration$;
commit;
