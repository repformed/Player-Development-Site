-- Rollback-only rehearsal. No emails, calls, records of real people or youth enrollment.
begin;
do $qa$
declare guardian uuid; other_parent uuid; staff uuid; ticket uuid; old_ticket uuid; policy text:='fictional-review-v1';
begin
 select u.id into strict staff from auth.users u where email='stage-owner@repformed-fixture.invalid';
 select user_id into strict guardian from public.member_accounts where account_type='parent' order by user_id limit 1;
 select user_id into strict other_parent from public.member_accounts where account_type='parent' and user_id<>guardian limit 1;
 if exists(select from paid_iq_staging.call_reviewers) or exists(select from paid_iq_staging.parent_calls)
 then raise exception 'Requires an empty rehearsal';end if;
 if exists(select from pg_proc p cross join unnest(array['authenticated','service_role','anon']) r
 where p.pronamespace='paid_iq_staging'::regnamespace and p.proname in ('request_call','cancel_call','confirm_call','redeem_call')
 and has_function_privilege(r,p.oid,'execute')) then raise exception 'Public grant';end if;
 perform set_config('request.jwt.claim.sub',guardian::text,true);
 begin
 perform paid_iq_staging.request_call('outdated',true,true,true);
 raise exception 'stale notice';
 exception when raise_exception then if sqlerrm<>'Review the notice and choices' then raise;end if;end;
 begin
 perform paid_iq_staging.request_call(policy,false,true,true);
 raise exception 'missing attestation';
 exception when raise_exception then if sqlerrm<>'Review the notice and choices' then raise;end if;end;
 old_ticket:=paid_iq_staging.request_call(policy,true,true,true);
 ticket:=paid_iq_staging.request_call(policy,true,true,false);
 if paid_iq_staging.confirm_call(ticket,policy,true,true,false) then raise exception 'self approval';end if;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 if paid_iq_staging.confirm_call(ticket,policy,true,true,false) then raise exception 'untrained';end if;
 insert into paid_iq_staging.call_reviewers values(staff,now()+interval '1 hour');
 if paid_iq_staging.confirm_call(old_ticket,policy,true,true,true) then raise exception 'superseded';end if;
 if paid_iq_staging.confirm_call(ticket,policy,true,true,true) then raise exception 'extra permission';end if;
 if paid_iq_staging.confirm_call(ticket,policy,false,true,false) then raise exception 'no call';end if;
 if paid_iq_staging.confirm_call(ticket,'wrong',true,true,false) then raise exception 'notice mismatch';end if;
 if not paid_iq_staging.confirm_call(ticket,policy,true,true,false) then raise exception 'match failed';end if;
 if paid_iq_staging.confirm_call(ticket,policy,true,true,false) then raise exception 'replay';end if;
 perform set_config('request.jwt.claim.sub',other_parent::text,true);
 if paid_iq_staging.cancel_call(ticket) or paid_iq_staging.redeem_call(ticket,gen_random_uuid()) then raise exception 'other family';end if;
 perform set_config('request.jwt.claim.sub',guardian::text,true);
 if not paid_iq_staging.cancel_call(ticket) or paid_iq_staging.redeem_call(ticket,gen_random_uuid()) then raise exception 'cancelled';end if;
 ticket:=paid_iq_staging.request_call(policy,true,false,true);
 update paid_iq_staging.parent_calls set requested_at=now()-interval '16 minutes' where id=ticket;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 if paid_iq_staging.confirm_call(ticket,policy,true,false,true) then raise exception 'late call';end if;
end $qa$;
select 'parent call rehearsal passed' result;
rollback;
