begin;
do $test$
begin
 insert into paid_iq_staging.clip_history values('fixture-rejected',true);
 begin
 update paid_iq_staging.video_slots set object_path='fixture-rejected' where track='Football IQ' and unit=1;
 raise exception 'expected rejection';
 exception when others then if sqlerrm<>'Upload canceled' then raise; end if; end;
 update paid_iq_staging.video_slots set object_path='fixture-live' where track='Football IQ' and unit=1;
 insert into paid_iq_staging.clip_history as h values('fixture-live',true)
 on conflict(path) do update set abandoned=true where h.abandoned;
 if found or not exists(select from paid_iq_staging.clip_history where path='fixture-live' and not abandoned)
 then raise exception 'published clip not protected';end if;
end $test$;
select public.fictional_abandon_clip('fixture-live') as unauthorized, count(*) as test_rows from paid_iq_staging.clip_history;
rollback;
