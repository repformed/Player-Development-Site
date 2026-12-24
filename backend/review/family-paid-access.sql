-- REVIEW ONLY. Run as one transaction. No Stripe credentials, price seeds,
-- browser write access, or production activation. Only a trusted server
-- verifier may supply evidence after checking fresh live Stripe objects.
create schema family_paid;
revoke all on schema family_paid from public,anon,authenticated,service_role;
create table family_paid.catalog(
 price text primary key check(price ~ '^price_[A-Za-z0-9]+$'),
 product text not null check(product ~ '^prod_[A-Za-z0-9]+$'),
 plan text not null check(plan in ('Foundation','Fundamentals','Position Development','Elite Coaching')),
 cadence text not null check(cadence in ('month','year')),
 unique(plan,cadence)
);
create table family_paid.orders(
 intent uuid primary key, profile uuid not null references public.player_profiles(id),
 buyer uuid not null, price text not null references family_paid.catalog,
 session_id text unique check(session_id ~ '^cs_live_[A-Za-z0-9]+$'),
 state text not null default 'pending' check(state in ('pending','active','closed')),
 subscription text unique check(subscription ~ '^sub_[A-Za-z0-9]+$'),
 customer text check(customer ~ '^cus_[A-Za-z0-9]+$'),
 invoice text, started bigint, paid bigint, ends bigint,
 check(state <> 'active' or (session_id is not null and subscription is not null
 and customer is not null and invoice is not null and started is not null and paid is not null
 and ends is not null and started<=paid and paid<ends))
);
create unique index one_open_order on family_paid.orders(profile) where state <> 'closed';
create table family_paid.invoices(
 invoice text primary key check(invoice ~ '^in_[A-Za-z0-9]+$'),
 intent uuid not null references family_paid.orders, paid bigint not null, ends bigint not null
);
alter table family_paid.orders enable row level security;
alter table family_paid.catalog enable row level security;
alter table family_paid.invoices enable row level security;
revoke all on all tables in schema family_paid from public,anon,authenticated,service_role;

-- Never infer authority over a minor from a payment or an age checkbox.
create function family_paid.eligible(target uuid,buyer uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select from public.player_profiles p
 join public.member_accounts m on m.user_id=p.owner_id and m.account_type='parent'
 where p.id=target and p.owner_id=buyer and p.age_group='18+'
 and not public.account_is_closing(buyer)
 and not exists(select from public.family_minor_profiles where profile_id=p.id)
 and not exists(select from public.showcase_profiles where id=p.id)
 and not exists(select from public.delivery_client_settings where client_id=buyer)
 and not exists(select from public.delivery_athlete_settings where profile_id=target))
$$;

-- Seed only after curriculum review. Titles alone are not stable lesson IDs.
create table family_paid.curriculum(
 ordinal integer primary key check (ordinal between 1 and 48),
 resource_id uuid unique not null references public.training_resources(id)
);
alter table family_paid.curriculum enable row level security;
revoke all on family_paid.curriculum from public,anon,authenticated,service_role;

create function family_paid.ready_through(target uuid,last_slot integer) returns boolean
language sql stable set search_path='' as $$
 select last_slot between 1 and 48 and count(distinct slot.ordinal)=last_slot
 from family_paid.curriculum slot
 join public.training_resources r on r.id=slot.resource_id
 join public.player_profiles p on p.id=target
 join public.lesson_quiz_releases q on q.resource_id=r.id
 join public.lesson_quiz_drafts d on d.resource_id=r.id and d.football_iq
 where slot.ordinal<=last_slot and r.status='published' and r.review_stage='approved'
 and r.visibility='member_only' and (r.content->'ages') ? p.age_group
 and jsonb_array_length(q.questions)=5 and nullif(r.asset_path,'') is not null
 and exists(select from storage.objects o where o.name=r.asset_path and o.bucket_id='training-media')
$$;

-- Private operations, owned by migration role. No grants to app roles.
create function family_paid.reserve(target uuid,buyer uuid,chosen_price text) returns uuid
language plpgsql set search_path='' as $$
declare k uuid:=gen_random_uuid();
begin
 if family_paid.eligible(target,buyer) is not true then raise exception 'Ineligible';end if;
 if family_paid.ready_through(target,48) is not true then raise exception 'Incomplete training library';end if;
 insert into family_paid.orders(intent,profile,buyer,price) values(k,target,buyer,chosen_price);
 return k;
end $$;
create function family_paid.attach(k uuid,sid text) returns void
language plpgsql set search_path='' as $$
begin
 update family_paid.orders set session_id=sid where intent=k and state='pending'
 and sid is not null and (session_id is null or session_id=sid);
 if not found then raise exception 'Invalid session'; end if;
end $$;

create function family_paid.apply(k uuid,sid text,prior_invoice text,action text,e jsonb) returns text
language plpgsql set search_path='' as $$
declare
 r family_paid.orders; c family_paid.catalog; b jsonb:=e->'binding';
 inv text:=e->>'invoice'; first_paid bigint:=(e->>'accessStartedAt')::bigint;
 t bigint:=(e->>'paidAt')::bigint; stop_at bigint:=(e->>'expiresAt')::bigint;
 period_start bigint:=(e->>'periodStart')::bigint;
 ts bigint:=floor(extract(epoch from now()));
begin
 select * into strict r from family_paid.orders where intent=k and session_id=sid for update;
 if r.state='closed' then return 'closed';end if;
 if action='expired' and r.state='pending' then
  update family_paid.orders set state='closed' where intent=k;return 'closed';
 end if;
 select * into strict c from family_paid.catalog where price=r.price;
 if (b->>'parent'=r.buyer::text and b->>'profile'=r.profile::text and b->>'price'=r.price
 and b->>'product'=c.product and b->>'plan'=c.plan and b->>'interval'=c.cadence
 and b->>'subscription' ~ '^sub_[A-Za-z0-9]+$' and b->>'customer' ~ '^cus_[A-Za-z0-9]+$'
 and (r.state='pending' or (b->>'subscription'=r.subscription and b->>'customer'=r.customer
 and first_paid=r.started))) is not true then raise exception 'Binding mismatch';end if;
 if prior_invoice is distinct from r.invoice then
  if action in ('activate','renew') and inv=r.invoice and t=r.paid and stop_at=r.ends then return 'duplicate';end if;
  raise exception 'Stale invoice';
 end if;
 if action='end' and r.state='active' and inv=r.invoice then
  update family_paid.orders set state='closed' where intent=k;return 'closed';
 end if;
 if (family_paid.eligible(r.profile,r.buyer) and period_start>0 and period_start<=t and t<=ts
 and ts<stop_at and stop_at-period_start<=86400::bigint*(case c.cadence when 'month' then 32 else 367 end))
 is not true then raise exception 'Invalid paid period';end if;
 if action='shorten' and r.state='active' and inv=r.invoice and t=r.paid and stop_at<r.ends then
  update family_paid.orders set ends=stop_at where intent=k;return 'shortened';
 end if;
 if ((action='activate' and r.state='pending' and first_paid=t) or
 (action='renew' and r.state='active' and period_start=r.ends and inv<>r.invoice))
 is not true then raise exception 'Invalid transition';end if;
 insert into family_paid.invoices values(inv,k,t,stop_at);
 update family_paid.orders set state='active',customer=b->>'customer',subscription=b->>'subscription',
 invoice=inv,started=first_paid,paid=t,ends=stop_at where intent=k;
 return action;
end $$;
revoke all on all functions in schema family_paid from public,anon,authenticated,service_role;

-- A paid order never writes a family default. Keep existing manual and
-- showcase paths for profiles that have never used this checkout.
create function family_paid.current_access(target uuid) returns table(plan text,started_at timestamptz)
language sql stable set search_path='' as $$
 select c.plan,to_timestamp(o.started) from family_paid.orders o join family_paid.catalog c using(price)
 where o.profile=target and o.state='active' and now()>=to_timestamp(o.paid) and now()<to_timestamp(o.ends)
 and public.can_view_athlete(target) and family_paid.eligible(o.profile,o.buyer)
$$;
revoke all on function family_paid.current_access(uuid) from public,anon,authenticated,service_role;

-- Require both current lessons and all prerequisites to remain available.
create function family_paid.open_slot(target uuid,lesson uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(
  select from family_paid.current_access(target) a
  join family_paid.curriculum slot on slot.resource_id=lesson
  where slot.ordinal<=2*(1+(date_trunc('week',now() at time zone 'America/Chicago')::date
    -date_trunc('week',a.started_at at time zone 'America/Chicago')::date)/7)
  and family_paid.ready_through(target,slot.ordinal+slot.ordinal%2)
  and not exists(
   select from family_paid.curriculum prior
   where prior.ordinal<=2*((slot.ordinal-1)/2)
   and not exists(
    select from public.lesson_quiz_attempts q
    where q.resource_id=prior.resource_id and q.profile_id=target
    and q.submitted_at between a.started_at and now()
    and jsonb_array_length(q.questions)>0
    and q.correct between 0 and jsonb_array_length(q.questions)
    and q.correct*5>=jsonb_array_length(q.questions)*4
   )
  )
 )
$$;
revoke all on function family_paid.open_slot(uuid,uuid) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.family_progress_package(athlete uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select case when exists(select from family_paid.orders where profile=athlete)
 then (select a.plan from family_paid.current_access(athlete) a join public.player_profiles p on p.id=athlete where p.owner_id=auth.uid())
 else (select d.title from public.player_profiles p join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active' left join public.delivery_athlete_settings a on a.profile_id=p.id join public.delivery_packages d on d.id=coalesce(a.package_id,c.package_id) where p.id=athlete and p.owner_id=auth.uid() and public.can_view_athlete(athlete) and coalesce(a.state,'active')='active') end $function$;


CREATE OR REPLACE FUNCTION public.standard_package_iq_matches(athlete uuid, lesson uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case when exists(select from family_paid.orders where profile=athlete)
 then family_paid.open_slot(athlete,lesson)
 else exists(select 1 from public.player_profiles p
 join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
 left join public.delivery_athlete_settings a on a.profile_id=p.id
 join public.training_resources r on r.id=lesson
 join public.lesson_quiz_releases q on q.resource_id=r.id
 join public.lesson_quiz_drafts d on d.resource_id=r.id and d.football_iq
 where p.id=athlete and coalesce(a.state,'active')='active'
 and (p.age_group='18+' or exists(select 1 from public.profile_settings where under18_enabled))
 and (r.content->'ages') ? p.age_group and r.status='published' and r.review_stage='approved' and r.visibility='member_only') end
$function$;


CREATE OR REPLACE FUNCTION public.package_iq_matches(athlete uuid, lesson uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select case when exists(select from family_paid.orders where profile=athlete) then family_paid.open_slot(athlete,lesson) else (
with target as (
 select ((substring(r.content->>'title' from '(?i)\mLesson +([0-9]{1,4})\M')::int+1)/2) as week_no, p.created_at
 from public.training_resources r cross join public.player_profiles p where r.id=lesson and p.id=athlete
)
select (public.standard_package_iq_matches(athlete,lesson) or public.showcase_lesson(athlete,lesson)) and exists(
 select 1 from target where week_no between 1 and 1+((date_trunc('week',now() at time zone 'America/Chicago')::date-date_trunc('week',created_at at time zone 'America/Chicago')::date)/7)
 and not exists(select 1 from generate_series(1,2*(week_no-1)) required(n) where not exists (
 select 1 from public.lesson_quiz_attempts a join public.training_resources r on r.id=a.resource_id join public.lesson_quiz_drafts d on d.resource_id=r.id and d.football_iq
 where a.profile_id=athlete and a.submitted_at is not null and jsonb_array_length(a.questions)>0 and a.correct*5>=jsonb_array_length(a.questions)*4
 and substring(r.content->>'title' from '(?i)\mLesson +([0-9]{1,4})\M')::int=required.n)))
) end
$function$;
