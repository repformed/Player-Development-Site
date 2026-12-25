-- Fictional staging. All checkout changes including the four simulated replacement purchases roll back.
begin;
do $qa$
declare
p uuid; b uuid; r public.fictional_pending_checkout%rowtype;w paid_iq_staging.windows%rowtype; i paid_iq_staging.initial_receipts%rowtype;fresh uuid:=gen_random_uuid();outcome text;plan_name text;tier_name text;expected int;v int;proof jsonb;sec bigint:=floor(extract(epoch from now()))::bigint;
begin
select id,owner_id into strict p,b from player_profiles where nickname='Fictional hosted checkout QA' and age_group='18+';
select * into strict r from fictional_pending_checkout where profile_id=p and retired_at is null;
select * into strict w from paid_iq_staging.windows where intent=r.intent_id;
select * into strict i from paid_iq_staging.initial_receipts where intent_id=r.intent_id;
if fictional_retire_checkout(r.intent_id,b,p,i.subscription_id,i.customer_id) then raise exception 'active retired';end if;
perform set_config('request.jwt.claim.sub',b::text,true);
select coalesce((select version from public.family_athlete_controls where profile_id=p),0) into v;
set local role authenticated;perform set_athlete_permission(p,true,v);reset role;
outcome:=fictional_paid_apply(r.intent_id,r.session_id,w.evidence->>'invoice','end',w.evidence);
if outcome<>'ended' then raise exception 'end %',outcome;end if;
if not fictional_retire_checkout(r.intent_id,b,p,i.subscription_id,i.customer_id) then raise exception 'retire';end if;
if not fictional_checkout_eligible(b,p) then raise exception 'ineligible';end if;

for plan_name,tier_name,expected in select * from (values ('Foundation','foundation',0),('Fundamentals','fundamentals',2),('Position Development','position-development',4),('Elite Coaching','elite-coaching',4)) t loop
begin
fresh:=gen_random_uuid();
insert into fictional_pending_checkout(profile_id,parent_id,plan,cadence,intent_id,session_id)values(p,b,plan_name,'month',fresh,'cs_test_rejoinQA');
proof:=w.evidence||jsonb_build_object('intent',fresh,'invoice','in_rejoinQA','session','cs_test_rejoinQA','tier',tier_name,'paidAt',sec,'accessStartedAt',sec,'periodStart',sec,'expiresAt',sec+2592000,'binding',(w.evidence->'binding')||jsonb_build_object('plan',plan_name,'subscription','sub_rejoinQA','customer','cus_rejoinQA'));
outcome:=fictional_paid_apply(fresh,'cs_test_rejoinQA',null,'activate',proof);
if outcome<>'activated' or fictional_retire_checkout(r.intent_id,b,p,i.subscription_id,i.customer_id) or fictional_paid_apply(r.intent_id,r.session_id,w.evidence->>'invoice','end',w.evidence)<>'closed' then raise exception 'late delivery';end if;
perform set_config('request.jwt.claim.sub',b::text,true); set local role authenticated;
if can_submit_athlete_video(p) is distinct from (tier_name='elite-coaching') or athlete_has_recording(p) is distinct from (tier_name='elite-coaching') then raise exception 'wrong review tier %',tier_name;end if;
perform set_config('request.jwt.claim.sub',i.athlete_id::text,true);
select count(*) into v from athlete_training_plan(p);
if v<>expected then raise exception 'wrong practice % %',tier_name,v;end if;
select count(*) into v from storage.objects where bucket_id='training-media';
if v<>expected+2 then raise exception 'wrong videos % %',tier_name,v;end if;
if can_submit_athlete_video(p) then raise exception 'only parents';end if;
reset role;
update paid_iq_staging.enrollments set state='ended' where profile_id=p;
set local role authenticated;
if exists(select from athlete_training_plan(p)) or exists(select from storage.objects where bucket_id='training-media') then raise exception 'ended access %',tier_name;end if;
reset role;
raise exception 'rollback package' using errcode='P7777';
exception when sqlstate 'P7777' then null;end;
end loop;end $qa$;
select 'four tiers passed' as result;rollback;
