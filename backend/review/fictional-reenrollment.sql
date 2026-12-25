-- Fictional staging only, after fictional-billing-sync. Preserve all payment references.
begin;
alter table public.fictional_pending_checkout add column retired_at timestamptz,
 drop constraint fictional_pending_checkout_pkey;
create unique index one_open_checkout_per_profile on public.fictional_pending_checkout(profile_id) where retired_at is null;
alter table paid_iq_staging.initial_receipts add column retired_at timestamptz,
 drop constraint initial_receipts_profile_id_key;
create unique index one_current_receipt_per_profile on paid_iq_staging.initial_receipts(profile_id) where retired_at is null;

-- Called only after fresh confirmation that Stripe has stopped billing.
-- A refund or a dispute alone never authorizes another subscription.
create function public.fictional_retire_checkout(reservation uuid, buyer uuid, athlete uuid, subscription_ref text, customer_ref text)
returns boolean language plpgsql security definer set search_path='' as $$
declare original paid_iq_staging.initial_receipts%rowtype;
begin
 perform 1 from public.fictional_pending_checkout r where r.intent_id=reservation
 and r.parent_id=buyer and r.profile_id=athlete and r.retired_at is null for update;
 if not found then return false;end if;
 select i.* into original from paid_iq_staging.initial_receipts i
 join paid_iq_staging.windows w on w.intent=i.intent_id and w.closed
 where i.profile_id=athlete and i.intent_id=reservation and i.retired_at is null
 and i.subscription_id=subscription_ref and i.customer_id=customer_ref for update of i,w;
 if not found then return false;end if;
 perform 1 from public.player_profiles p join public.family_athlete_links l on l.profile_id=p.id
 where p.id=athlete and p.owner_id=buyer and l.athlete_user_id=original.athlete_id
 and l.revoked_at is null and p.age_group='18+' and not exists(select from public.showcase_profiles where id=p.id)
 for update of p,l;
 if not found then return false;end if;
 perform 1 from public.delivery_athlete_settings where profile_id=athlete and state='paused'
 and package_id=original.package_id for update;
 if not found then return false;end if;
 -- The closed window retains the original evidence and all claimed invoices.
 delete from paid_iq_staging.enrollments where profile_id=athlete and state='ended' and access_started_at=original.starts;
 if not found then return false;end if;
 update public.delivery_athlete_settings set package_id=null,version=version+1 where profile_id=athlete;
 update paid_iq_staging.initial_receipts set retired_at=now() where intent_id=reservation;
 update public.fictional_pending_checkout set retired_at=now() where intent_id=reservation;
 return true;
end $$;
revoke all on function public.fictional_retire_checkout(uuid,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.fictional_retire_checkout(uuid,uuid,uuid,text,text) to service_role;
commit;
