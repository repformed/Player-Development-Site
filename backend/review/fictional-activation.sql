-- Disposable sandbox exercise only. No exposed RPC or operational grants.
-- Run after 030, paid-iq-access and fictional-pending-checkout. The caller must
-- have completedPurchase evidence from fresh sandbox records, not an event body.
begin;
-- Claim each invoice once across both paths, including concurrent transactions.
create table paid_iq_staging.invoice_claims (
 invoice_id text primary key,
 intent_id uuid not null references public.fictional_pending_checkout(intent_id)
);
alter table paid_iq_staging.invoice_claims enable row level security;
revoke all on paid_iq_staging.invoice_claims from public,anon,authenticated,service_role;

create table paid_iq_staging.initial_receipts (
 intent_id uuid primary key references public.fictional_pending_checkout(intent_id),
 profile_id uuid unique not null references public.player_profiles(id),
 athlete_id uuid not null,
 session_id text unique not null check(session_id ~ '^cs_test_[A-Za-z0-9]+$'),
 subscription_id text unique not null check(subscription_id ~ '^sub_[A-Za-z0-9_]+$'),
 invoice_id text unique not null check(invoice_id ~ '^in_[A-Za-z0-9_]+$'),
 customer_id text not null check(customer_id ~ '^cus_[A-Za-z0-9_]+$'),
 package_id uuid not null references public.delivery_packages(id),
 cadence text not null check(cadence in ('month','year')),
 starts timestamptz not null,
 ends timestamptz not null,
 check (isfinite(starts) and isfinite(ends) and starts < ends)
);
alter table paid_iq_staging.initial_receipts enable row level security;
revoke all on paid_iq_staging.initial_receipts from public,anon,authenticated,service_role;

create function paid_iq_staging.apply_initial_purchase(
 intent uuid, session_ref text, buyer uuid, athlete uuid, plan_name text, cadence_name text,
 subscription_ref text, invoice_ref text, customer_ref text, paid timestamptz, expires timestamptz
) returns text language plpgsql security invoker set search_path='' as $body$
declare
 reserved_at timestamptz;
 pkg uuid;
 learner uuid;
 tier_name text;
 prior paid_iq_staging.initial_receipts%rowtype;
 settings public.delivery_athlete_settings%rowtype;
begin
 tier_name := case plan_name when 'Foundation' then 'foundation'
  when 'Fundamentals' then 'fundamentals'
  when 'Position Development' then 'position-development'
  when 'Elite Coaching' then 'elite-coaching' end;
 if tier_name is null or (paid <= now() and expires > now()
     and expires - paid <= case cadence_name when 'month' then interval '744 hours'
       when 'year' then interval '8784 hours' end) is not true then
   raise exception 'Inactive payment window';
 end if;
 -- Serialize against reservation edits and concurrent fulfillment attempts.
 select r.created_at into reserved_at from public.fictional_pending_checkout r
 where r.intent_id=intent and r.session_id=session_ref and r.profile_id=athlete
   and r.parent_id=buyer and r.plan=plan_name and r.cadence=cadence_name
   and paid >= r.created_at - interval '60 seconds' for update;
 if not found then raise exception 'Reservation mismatch'; end if;
 select l.athlete_user_id,d.package_id into strict learner,pkg
 from public.player_profiles p
 join public.member_accounts m on m.user_id=p.owner_id and m.account_type='parent'
 join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
 join public.family_athlete_links l on l.profile_id=p.id and l.revoked_at is null and l.linked_at <= reserved_at
 join paid_iq_staging.package_tiers d on d.tier=tier_name
 where p.id=athlete and p.owner_id=buyer and p.age_group='18+' and l.athlete_user_id<>buyer
  and not exists(select 1 from public.showcase_profiles s where s.id=p.id)
 for update of p,m,c,l,d;
 select * into strict settings from public.delivery_athlete_settings where profile_id=athlete for update;
 select * into prior from paid_iq_staging.initial_receipts where intent_id=intent;
 if found then
   if (prior.profile_id=athlete and prior.athlete_id=learner and prior.session_id=session_ref
    and prior.subscription_id=subscription_ref and prior.invoice_id=invoice_ref
    and prior.customer_id=customer_ref and prior.package_id=pkg
    and prior.cadence=cadence_name and prior.starts=paid and prior.ends=expires and settings.state='active' and settings.package_id=pkg
    and exists(select 1 from paid_iq_staging.enrollments e where e.profile_id=athlete
      and e.tier=tier_name and e.state='active' and e.access_started_at=paid and e.paid_until=expires))
    is true then return 'already applied'; end if;
   raise exception 'Conflicting or superseded receipt';
 end if;
 if settings.state is distinct from 'paused' or settings.package_id is not null then
   raise exception 'Package already assigned';
 end if;
 insert into paid_iq_staging.invoice_claims values(invoice_ref,intent);
 insert into paid_iq_staging.initial_receipts values
  (intent,athlete,learner,session_ref,subscription_ref,invoice_ref,customer_ref,pkg,cadence_name,paid,expires);
 insert into paid_iq_staging.enrollments(profile_id,tier,state,access_started_at,verified_at,paid_until)
 values(athlete,tier_name,'active',paid,now(),expires);
 update public.delivery_athlete_settings set state='active', package_id=pkg, version=version+1
 where profile_id=athlete;
 if not found then raise exception 'Delivery update failed'; end if;
 return 'activated';
end;
$body$;
revoke all on function paid_iq_staging.apply_initial_purchase(uuid,text,uuid,uuid,text,text,text,text,text,timestamptz,timestamptz)
 from public,anon,authenticated,service_role;
-- Offline only. The trusted caller must verify the current sandbox subscription
-- and invoice before supplying a continuous paid window. No event handler.
create table paid_iq_staging.renewals (
 intent_id uuid not null references paid_iq_staging.initial_receipts(intent_id),
 invoice_id text primary key check(invoice_id ~ '^in_[A-Za-z0-9_]+$'),
 starts timestamptz not null,
 paid_at timestamptz not null,
 ends timestamptz not null,
 unique(intent_id,starts),
 check(isfinite(starts) and isfinite(ends) and starts<=paid_at and paid_at<ends)
);
alter table paid_iq_staging.renewals enable row level security;
revoke all on paid_iq_staging.renewals from public,anon,authenticated,service_role;

create function paid_iq_staging.renew_purchase(
 intent uuid, buyer uuid, athlete uuid, subscription_ref text, customer_ref text,
 invoice_ref text, period_start timestamptz, paid timestamptz, expires timestamptz
) returns text language plpgsql security invoker set search_path='' as $body$
declare
 first_paid paid_iq_staging.initial_receipts%rowtype;
 reservation public.fictional_pending_checkout%rowtype;
 enrollment paid_iq_staging.enrollments%rowtype;
 prior paid_iq_staging.renewals%rowtype;
begin
 select * into strict reservation from public.fictional_pending_checkout
 where intent_id=intent and parent_id=buyer and profile_id=athlete for update;
 select * into strict first_paid from paid_iq_staging.initial_receipts
 where intent_id=intent and profile_id=athlete and subscription_id=subscription_ref
   and customer_id=customer_ref and session_id=reservation.session_id and cadence=reservation.cadence for update;
 if (period_start<=paid and paid<=now() and expires>now()
     and expires-period_start <= case reservation.cadence when 'month' then interval '744 hours'
        when 'year' then interval '8784 hours' end) is not true
    or exists(select 1 from paid_iq_staging.initial_receipts where invoice_id=invoice_ref)
 then raise exception 'Invalid renewal window or invoice'; end if;
 perform 1 from public.player_profiles p
 join public.member_accounts m on m.user_id=p.owner_id and m.account_type='parent'
 join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
 join public.family_athlete_links l on l.profile_id=p.id and l.revoked_at is null
   and l.athlete_user_id=first_paid.athlete_id and l.linked_at<=reservation.created_at
 join public.delivery_athlete_settings a on a.profile_id=p.id and a.state='active'
   and a.package_id=first_paid.package_id
 where p.id=athlete and p.owner_id=buyer and p.age_group='18+'
   and not exists(select 1 from public.showcase_profiles s where s.id=p.id)
 for update of p,m,c,l,a;
 if not found then raise exception 'Eligibility changed'; end if;
 select e.* into strict enrollment from paid_iq_staging.enrollments e
 join paid_iq_staging.package_tiers t on t.tier=e.tier and t.package_id=first_paid.package_id
 where e.profile_id=athlete and e.state='active' and e.access_started_at=first_paid.starts
 for update of e,t;
 select * into prior from paid_iq_staging.renewals where invoice_id=invoice_ref;
 if found then
   if prior.intent_id=intent and prior.starts=period_start and prior.paid_at=paid
      and prior.ends=expires and enrollment.paid_until=expires then return 'already applied'; end if;
   raise exception 'Conflicting renewal';
 end if;
 if enrollment.paid_until is distinct from period_start then raise exception 'Discontinuous renewal'; end if;
 insert into paid_iq_staging.invoice_claims values(invoice_ref,intent);
 insert into paid_iq_staging.renewals values(intent,invoice_ref,period_start,paid,expires);
 update paid_iq_staging.enrollments set paid_until=expires,verified_at=now() where profile_id=athlete;
 return 'renewed';
end;
$body$;
revoke all on function paid_iq_staging.renew_purchase(uuid,uuid,uuid,text,text,text,timestamptz,timestamptz,timestamptz)
 from public,anon,authenticated,service_role;

-- Only an independently confirmed effective cancellation for the latest invoice.
-- Scheduled cancellations keep their existing access until the paid window ends.
create function paid_iq_staging.end_purchase(
 intent uuid, athlete uuid, subscription_ref text, customer_ref text, invoice_ref text, ended timestamptz
) returns text language plpgsql security invoker set search_path='' as $body$
declare
 initial paid_iq_staging.initial_receipts%rowtype;
 latest paid_iq_staging.renewals%rowtype;
 current_access paid_iq_staging.enrollments%rowtype;
begin
 select * into strict initial from paid_iq_staging.initial_receipts
 where intent_id=intent and profile_id=athlete and subscription_id=subscription_ref
 and customer_id=customer_ref for update;
 perform 1 from public.delivery_athlete_settings where profile_id=athlete for update;
 select * into strict current_access from paid_iq_staging.enrollments
 where profile_id=athlete and access_started_at=initial.starts for update;
 select * into latest from paid_iq_staging.renewals where intent_id=intent order by starts desc limit 1;
 if (invoice_ref=coalesce(latest.invoice_id,initial.invoice_id)
     and ended>=coalesce(latest.paid_at,initial.starts) and ended<=now()
     and current_access.paid_until=coalesce(latest.ends,initial.ends)) is not true
 then raise exception 'Stale or future cancellation'; end if;
 if current_access.state='ended' then return 'already ended'; end if;
 update paid_iq_staging.enrollments set state='ended' where profile_id=athlete;
 update public.delivery_athlete_settings set state='paused',version=version+1
 where profile_id=athlete and package_id=initial.package_id and state='active';
 return 'ended';
end;
$body$;
revoke all on function paid_iq_staging.end_purchase(uuid,uuid,text,text,text,timestamptz)
 from public,anon,authenticated,service_role;
commit;
