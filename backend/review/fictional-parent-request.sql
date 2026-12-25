-- Fictional staging only. No child data, access grants or outbound messages.
begin;
create table paid_iq_staging.parent_requests (
 parent_id uuid primary key references auth.users(id) on delete cascade,
 request_id uuid not null unique default gen_random_uuid(),
 notice_version text not null,
 opened_at timestamptz not null,
 accepted_at timestamptz,
 can_login boolean not null default false,
 send_updates boolean not null default false,
 check(accepted_at is null or accepted_at>=opened_at)
);
alter table paid_iq_staging.parent_requests enable row level security;
revoke all on paid_iq_staging.parent_requests from public,anon,authenticated,service_role;
create function public.fictional_parent_request(
 action_name text, expected_request uuid default null, notice_seen text default null,
 guardian_confirmed boolean default false, training_approved boolean default false,
 login_choice boolean default false, update_choice boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $body$
declare
 actor uuid:=auth.uid();
 notice constant text:='family-training-preview-1';
 req paid_iq_staging.parent_requests%rowtype;
 stamp timestamptz;
begin
 if actor is null or public.current_account_role() is distinct from 'parent'
 or public.account_is_closing(actor) is not false
 or exists(select from public.guardian_managed_athletes g where g.user_id=actor)
 then raise exception 'Fictional parent required';end if;
 perform 1 from public.member_accounts m join auth.users u on u.id=m.user_id
 where m.user_id=actor and m.account_type='parent' and u.email_confirmed_at is not null
 and u.email in ('stage-parent-a@repformed-fixture.invalid','stage-parent-b@repformed-fixture.invalid')
 for update of m;
 if not found then raise exception 'Fictional parent required';end if;
 stamp:=clock_timestamp();
 select * into req from paid_iq_staging.parent_requests r where r.parent_id=actor for update;
 if action_name='withdraw' then
  delete from paid_iq_staging.parent_requests r where r.parent_id=actor and r.request_id=expected_request;
  if not found then raise exception 'Refresh request'; end if;
  return jsonb_build_object('state','none');
 end if;
 if req.request_id is not null and (req.notice_version<>notice or stamp>=req.opened_at+interval '24 hours') then
  delete from paid_iq_staging.parent_requests r where r.parent_id=actor;
  req:=null;
 end if;
 if action_name='begin' then
  if notice_seen is distinct from notice or expected_request is not null then raise exception 'Refresh notice';end if;
  if req.request_id is null then
   insert into paid_iq_staging.parent_requests(parent_id,notice_version,opened_at)
    values(actor,notice,stamp) returning * into req;
  end if;
 elsif action_name='accept' then
  if expected_request is null or req.request_id is distinct from expected_request
    or notice_seen is distinct from notice or guardian_confirmed is not true or training_approved is not true
    or login_choice is null or update_choice is null then raise exception 'Refresh request';end if;
  if req.accepted_at is not null then
   if req.can_login<>login_choice or req.send_updates<>update_choice then raise exception 'Refresh request';end if;
  else
   update paid_iq_staging.parent_requests r set accepted_at=stamp,can_login=login_choice,send_updates=update_choice
    where r.parent_id=actor returning * into req;
  end if;
 elsif action_name is distinct from 'read' then raise exception 'Unknown request'; end if;
 if req.request_id is null then return jsonb_build_object('state','none');end if;
 return jsonb_build_object('state',case when req.accepted_at is null then 'notice' else 'pending' end,
   'request',req.request_id,'notice',req.notice_version,'expires',req.opened_at+interval '24 hours',
   'login',req.can_login,'updates',req.send_updates);
end $body$;
revoke all on function public.fictional_parent_request(text,uuid,text,boolean,boolean,boolean,boolean) from public,anon,service_role;
grant execute on function public.fictional_parent_request(text,uuid,text,boolean,boolean,boolean,boolean) to authenticated;
commit;
