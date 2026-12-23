-- Fictional project only, after 030, paid-iq-access and fictional-activation.
-- Keep complimentary accounts on their existing progression path.
begin;
insert into paid_iq_staging.curriculum select n,resource_id from fictional_iq.slots;
insert into paid_iq_staging.package_tiers values
('90000000-0000-4000-8000-000000000040','foundation'),
('90000000-0000-4000-8000-000000000041','fundamentals'),
('90000000-0000-4000-8000-000000000042','position-development'),
('90000000-0000-4000-8000-000000000043','elite-coaching');
do $$ begin
 if (select count(*) from paid_iq_staging.curriculum)<>48 then raise exception 'Incomplete curriculum';end if;
end $$;
create table paid_iq_staging.windows(
 intent uuid primary key references paid_iq_staging.initial_receipts(intent_id),
 evidence jsonb not null, closed boolean not null default false
);
alter table paid_iq_staging.windows enable row level security;
revoke all on paid_iq_staging.windows from public,anon,authenticated,service_role;

-- Pin the client, the original learner, the reservation and the package on every read.
alter function fictional_iq.open_slot(uuid,uuid,timestamptz) rename to complimentary_slot;
create function fictional_iq.open_slot(athlete uuid,lesson uuid,instant timestamptz)
returns boolean language sql stable set search_path='' as $$
select case when exists(select from public.showcase_profiles where id=athlete)
 then fictional_iq.complimentary_slot(athlete,lesson,instant)
 else exists(
 select from paid_iq_staging.initial_receipts i
 join public.fictional_pending_checkout r on r.intent_id=i.intent_id
 join public.player_profiles p on p.id=i.profile_id and p.owner_id=r.parent_id
 join public.family_athlete_links l on l.profile_id=p.id and l.athlete_user_id=i.athlete_id and l.revoked_at is null
 join paid_iq_staging.windows w on w.intent=i.intent_id and not w.closed
 join paid_iq_staging.enrollments e on e.profile_id=p.id and e.state='active'
 where p.id=athlete and e.access_started_at<=instant and instant<e.paid_until
 and paid_iq_staging.permitted(athlete,lesson)) end
$$;
revoke all on function fictional_iq.open_slot(uuid,uuid,timestamptz) from public,anon,authenticated,service_role;

create function public.fictional_paid_state(reservation uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('previous',w.evidence,'closed',w.closed)
 from paid_iq_staging.windows w where w.intent=reservation
$$;
create function public.fictional_paid_apply(reservation uuid,session_ref text,prior_invoice text,action text,evidence jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
 r public.fictional_pending_checkout%rowtype;
 b jsonb:=evidence->'binding';
 prev paid_iq_staging.windows%rowtype;
 result text;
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
end $$;
revoke all on function public.fictional_paid_state(uuid),public.fictional_paid_apply(uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.fictional_paid_state(uuid),public.fictional_paid_apply(uuid,text,text,text,jsonb) to service_role;
-- Match media requests to the authenticated parent or linked adult.
create function public.fictional_paid_media(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from paid_iq_staging.initial_receipts i
 join public.training_resources t on t.asset_path=object_name
 join public.player_profiles p on p.id=i.profile_id
 where auth.uid() in(p.owner_id,i.athlete_id)
 and public.can_view_athlete(p.id) and fictional_iq.open_slot(p.id,t.id,now()))
$$;
revoke all on function public.fictional_paid_media(text) from public,anon;
grant execute on function public.fictional_paid_media(text) to authenticated;
create policy "Fictional paid athlete lesson media" on storage.objects for select to authenticated
 using(bucket_id='training-media' and public.fictional_paid_media(name));
-- Retain history and previous attempts, changing only the calendar anchor.
do $cal$
declare def text:=pg_get_functiondef('public.parent_iq_calendar(uuid)'::regprocedure);
begin
 if position('date_trunc(''week'',created_at at time zone' in def)=0 then raise exception 'Unexpected calendar';end if;
 execute replace(def,'date_trunc(''week'',created_at at time zone',
 'date_trunc(''week'',coalesce((select e.access_started_at from paid_iq_staging.enrollments e where e.profile_id=athlete),created_at) at time zone');
end $cal$;
commit;
