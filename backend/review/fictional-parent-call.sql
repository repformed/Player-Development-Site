-- Pre-enrollment rehearsal only. No child data or recording. No user-facing grants.
-- The parent presents the single-use request ID during a live, unrecorded call.
-- Reviewer status must be independently provisioned and time limited.
create table paid_iq_staging.call_reviewers(
 reviewer uuid primary key references auth.users(id) on delete cascade,
 trained_until timestamptz not null check(isfinite(trained_until))
);
create table paid_iq_staging.parent_calls(
 id uuid primary key default gen_random_uuid(),
 guardian uuid not null references auth.users(id) on delete cascade,
 notice text not null check(notice='fictional-review-v1'),
 requested_at timestamptz not null default clock_timestamp(),
 login boolean not null, updates boolean not null,
 reviewer uuid references auth.users(id),
 reviewed_at timestamptz, withdrawn_at timestamptz, used_at timestamptz,
 check(login or updates),check(guardian<>reviewer),
 check((reviewer is null)=(reviewed_at is null))
);
alter table paid_iq_staging.call_reviewers enable row level security;
alter table paid_iq_staging.parent_calls enable row level security;
revoke all on paid_iq_staging.call_reviewers,paid_iq_staging.parent_calls from public,anon,authenticated,service_role;

create function paid_iq_staging.call_parent_ok(person uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from auth.users u join public.member_accounts m on m.user_id=u.id
 where u.id=person and u.email_confirmed_at is not null and m.account_type='parent'
 and split_part(u.email,'@',2)='repformed-fixture.invalid'
 and not public.account_is_closing(person)
 and not exists(select from public.guardian_managed_athletes where user_id=person))
$$;

create function paid_iq_staging.request_call(version_seen text,attested boolean,sign_in boolean,progress boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare request_id uuid;
begin
 if public.current_account_role() is distinct from 'parent' or not paid_iq_staging.call_parent_ok(auth.uid())
 or version_seen is distinct from 'fictional-review-v1' or attested is not true
 or sign_in is null or progress is null or not(sign_in or progress) then raise exception 'Review the notice and choices';end if;
 perform 1 from auth.users where id=auth.uid() for update;
 update paid_iq_staging.parent_calls set withdrawn_at=clock_timestamp()
 where guardian=auth.uid() and withdrawn_at is null and used_at is null;
 insert into paid_iq_staging.parent_calls(guardian,notice,login,updates)
 values(auth.uid(),version_seen,sign_in,progress) returning id into request_id;
 return request_id;
end $$;

create function paid_iq_staging.cancel_call(request_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update paid_iq_staging.parent_calls set withdrawn_at=clock_timestamp()
 where id=request_id and guardian=auth.uid() and withdrawn_at is null and used_at is null;
 return found;
end $$;

-- The trained reviewer must hear the choices from the parent and enter them independently.
create function paid_iq_staging.confirm_call(request_id uuid,notice_read text,
 live_guardian_confirmed boolean,sign_in boolean,progress boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if public.current_account_role() is distinct from 'owner' or live_guardian_confirmed is not true
 or public.account_is_closing(auth.uid()) then return false;end if;
 perform 1 from paid_iq_staging.call_reviewers r join auth.users u on u.id=r.reviewer
 where r.reviewer=auth.uid() and r.trained_until>clock_timestamp()
 and u.email='stage-owner@repformed-fixture.invalid' and u.email_confirmed_at is not null for share of r;
 if not found then return false;end if;
 update paid_iq_staging.parent_calls c set reviewer=auth.uid(),reviewed_at=clock_timestamp()
 where c.id=request_id and c.guardian<>auth.uid() and paid_iq_staging.call_parent_ok(c.guardian)
 and c.notice=notice_read and c.login=sign_in and c.updates=progress
 and c.reviewed_at is null and c.withdrawn_at is null and c.used_at is null
 and c.requested_at>clock_timestamp()-interval '15 minutes';
 return found;
end $$;

-- Consuming the call and recording its exact choices succeed or roll back together.
-- This cannot run on hosted staging with its adult-only profiles.
create function paid_iq_staging.redeem_call(request_id uuid,athlete uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare c paid_iq_staging.parent_calls;
begin
 if public.current_account_role() is distinct from 'parent' or not paid_iq_staging.call_parent_ok(auth.uid()) then return false;end if;
 select * into c from paid_iq_staging.parent_calls where id=request_id and guardian=auth.uid()
 and withdrawn_at is null and used_at is null and reviewed_at is not null
 and requested_at>clock_timestamp()-interval '15 minutes' for update;
 if not found or not exists(select from paid_iq_staging.call_reviewers where reviewer=c.reviewer and trained_until>clock_timestamp())
 then return false;end if;
 perform paid_iq_staging.record_verified_guardian(athlete,c.guardian,c.id,c.notice,c.reviewed_at,
  c.reviewed_at+interval '1 day',c.login,c.updates);
 update paid_iq_staging.parent_calls set used_at=clock_timestamp() where id=c.id;
 return true;
end $$;
revoke all on function paid_iq_staging.call_parent_ok(uuid),
 paid_iq_staging.request_call(text,boolean,boolean,boolean),
 paid_iq_staging.cancel_call(uuid),paid_iq_staging.confirm_call(uuid,text,boolean,boolean,boolean),
 paid_iq_staging.redeem_call(uuid,uuid) from public,anon,authenticated,service_role;
