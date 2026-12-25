-- Fictional hosted purchase only. Leave subscription and grades untouched.
begin;
do $qa$
declare r public.fictional_pending_checkout%rowtype; proof jsonb; shorter jsonb; outcome text;
begin
 select c.* into strict r from public.fictional_pending_checkout c join public.player_profiles p
 on p.id=c.profile_id where p.nickname='Fictional hosted checkout QA' and p.age_group='18+' and c.retired_at is null;
 select w.evidence into strict proof from paid_iq_staging.windows w where w.intent=r.intent_id and not w.closed;
 shorter:=proof||jsonb_build_object('expiresAt',(proof->>'expiresAt')::bigint-60);
 outcome:=public.fictional_paid_apply(r.intent_id,r.session_id,proof->>'invoice','shorten',shorter);
 if outcome<>'shortened' or not exists(select from paid_iq_staging.enrollments
 where profile_id=r.profile_id and paid_until=to_timestamp((shorter->>'expiresAt')::bigint))
 then raise exception 'Did not shorten'; end if;
 begin
 perform public.fictional_paid_apply(r.intent_id,r.session_id,proof->>'invoice','shorten',proof);
 raise exception 'Reopened' using errcode='P7777';
 exception when raise_exception then if sqlerrm<>'Invalid shortened window' then raise;end if;end;
 outcome:=public.fictional_paid_apply(r.intent_id,r.session_id,proof->>'invoice','end',shorter);
 if outcome<>'ended' then raise exception 'Cancellation failed';end if;
end $qa$;
select 'shortening, stale replay and cancellation passed' as result;
rollback;
