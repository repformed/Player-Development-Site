-- Review only. No automatic migration or entitlements. This table is for the
-- fictional staging checkout function. No client policies or browser grants.
begin;
create table public.fictional_pending_checkout (
  profile_id uuid primary key references public.player_profiles(id) on delete restrict,
  parent_id uuid not null,
  intent_id uuid not null default gen_random_uuid() unique,
  created_at timestamptz not null default now(),
  plan text not null check(plan in ('Foundation','Fundamentals','Position Development','Elite Coaching')),
  cadence text not null check(cadence in ('month','year')),
  session_id text unique check(session_id ~ '^cs_test_[A-Za-z0-9]+$')
);
alter table public.fictional_pending_checkout enable row level security;
revoke all on public.fictional_pending_checkout from public,anon,authenticated,service_role;
grant select, insert(profile_id,parent_id,plan,cadence), update(session_id), delete
 on public.fictional_pending_checkout to service_role;
commit;
