-- Fictional staging only. Apply after billing sync and specialist paths.
begin;
CREATE OR REPLACE FUNCTION public.fictional_paid_apply(reservation uuid, session_ref text, prior_invoice text, action text, evidence jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r public.fictional_pending_checkout%rowtype;
 b jsonb:=evidence->'binding';
 prev paid_iq_staging.windows%rowtype;
 result text; cutoff timestamptz; old_end timestamptz;
begin
 select * into strict r from public.fictional_pending_checkout where intent_id=reservation
 and session_id=session_ref for update;
 select * into prev from paid_iq_staging.windows where intent=reservation for update;
 if prev.closed is true then return 'closed';end if;
 if prior_invoice is distinct from (prev.evidence->>'invoice') then raise exception 'Stale invoice';end if;
 if (b->>'profile'=r.profile_id::text and b->>'parent'=r.parent_id::text
 and b->>'plan'=r.plan and b->>'interval'=r.cadence
 and (prev.intent is null or b=prev.evidence->'binding')
 and not exists(select from public.showcase_profiles where id=r.profile_id)) is not true
 then raise exception 'Invalid binding';end if;
 if action='end' and prev.intent is not null and prev.evidence=evidence then
  result:=paid_iq_staging.end_purchase(reservation,r.profile_id,b->>'subscription',b->>'customer',prior_invoice,now());
  update paid_iq_staging.windows set closed=true where intent=reservation;
  return result;
 elsif action='shorten' and prev.intent is not null then
  cutoff:=to_timestamp((evidence->>'expiresAt')::bigint);
  old_end:=to_timestamp((prev.evidence->>'expiresAt')::bigint);
  if (evidence-'expiresAt'=prev.evidence-'expiresAt' and now()<cutoff and cutoff<old_end) is not true
  then raise exception 'Invalid shortened window'; end if;
  update paid_iq_staging.enrollments set paid_until=cutoff
   where profile_id=r.profile_id and state='active' and paid_until=old_end
   and access_started_at=to_timestamp((evidence->>'accessStartedAt')::bigint);
  if not found then raise exception 'Inactive or stale window'; end if;
  update paid_iq_staging.renewals set ends=cutoff where intent_id=reservation
    and invoice_id=prior_invoice and ends=old_end;
  if not found then
   update paid_iq_staging.initial_receipts set ends=cutoff where intent_id=reservation
    and invoice_id=prior_invoice and ends=old_end and retired_at is null;
   if not found then raise exception 'Stale receipt'; end if;
  end if;
  update paid_iq_staging.windows set evidence=fictional_paid_apply.evidence where intent=reservation;
  return 'shortened';
 elsif action='activate' and prev.intent is null then
  result:=paid_iq_staging.apply_initial_purchase(reservation,session_ref,r.parent_id,r.profile_id,r.plan,r.cadence,
   b->>'subscription',evidence->>'invoice',b->>'customer',to_timestamp((evidence->>'paidAt')::bigint),to_timestamp((evidence->>'expiresAt')::bigint));
  insert into paid_iq_staging.windows values(reservation,evidence,false);
 elsif action='renew' and prev.intent is not null and evidence->>'invoice'<>prior_invoice then
  result:=paid_iq_staging.renew_purchase(reservation,r.parent_id,r.profile_id,b->>'subscription',b->>'customer',
   evidence->>'invoice',to_timestamp((evidence->>'periodStart')::bigint),to_timestamp((evidence->>'paidAt')::bigint),to_timestamp((evidence->>'expiresAt')::bigint));
  update paid_iq_staging.windows set evidence=fictional_paid_apply.evidence where intent=reservation;
 else raise exception 'Invalid transition';end if;
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION public.fictional_practice_cards(target uuid)
 RETURNS TABLE(track text, wk integer, session_no integer, title text, steps text, checkpoint text, signed_at timestamp with time zone, can_sign boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pos text; package_name text; is_parent boolean; last_week int:=0; pair_no integer;
begin
 select p.position,d.title,p.owner_id=auth.uid() and public.current_account_role()='parent'
 into pos,package_name,is_parent from public.player_profiles p
 join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
 join public.delivery_athlete_settings a on a.profile_id=p.id and a.state='active'
 join public.delivery_packages d on d.id=a.package_id
 where p.id=target and p.age_group='18+' and public.can_view_athlete(target)
 and public.current_account_role() in ('parent','athlete')
 and not exists(select from public.family_minor_profiles m where m.profile_id=p.id)
 and d.title in ('Fundamentals','Position Development','Elite')
 and (exists(select from public.showcase_profiles s where s.id=p.id and s.owner_id=p.owner_id)
 or paid_iq_staging.current_tier(p.id)=case d.title when 'Fundamentals' then 'fundamentals'
 when 'Position Development' then 'position-development' when 'Elite' then 'elite-coaching' end);
 if not found or pos is null then return; end if;
 for pair_no in 1..24 loop
   exit when (select count(*) from fictional_iq.slots s
     where s.n in (pair_no*2-1,pair_no*2)
     and fictional_iq.open_slot(target,s.resource_id,now()))<>2;
   last_week:=pair_no;
 end loop;
 return query
 select u.track,w.n,b.n,u.title,
 case when w.n<=12 then case b.n when 1 then u.setup||'. Pause and check your position.'
 else u.setup||'. '||u.variation||'.' end
 else case b.n when 1 then 'Review the cue for '||prior.title||'. '||prior.setup||'. Reset completely. '||u.setup||'.'
 else 'Have a partner call one or two before you start. On one, use the first action. On two, add the second. First action: '||u.setup||'. Second action: '||u.variation||'.' end end,
 u.checkpoint,log.signed_at,is_parent
 from generate_series(1,last_week) w(n) cross join generate_series(1,2) b(n)
 join paid_iq_staging.practice_units u on u.unit=1+(w.n-1)%12
 join paid_iq_staging.practice_units prior on prior.track=u.track and prior.unit=1+(u.unit+10)%12
 left join paid_iq_staging.practice_log log on log.athlete=target and log.track=u.track and log.wk=w.n and log.session_no=b.n
 where u.track=case when pos in ('Offensive line','Defensive line','Long snapper') then 'Line movement' else 'Skill movement' end
 or (package_name in ('Position Development','Elite') and u.track=pos and pos in
 ('Quarterback','Wide receiver','Running back','Offensive line','Defensive line','Linebacker','Defensive back','Fullback','Tight end','Cornerback','Safety','Kicker','Punter','Long snapper','Returner'))
 order by w.n desc,b.n,u.track like '%movement' desc;
end $function$
;
revoke all on function public.fictional_paid_apply(uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.fictional_paid_apply(uuid,text,text,text,jsonb) to service_role;
commit;
