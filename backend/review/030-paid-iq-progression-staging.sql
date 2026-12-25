-- STAGING PROPOSAL ONLY. Not an automatic migration, payment handler, or production grant.
-- Requires the existing lesson quiz drafts/releases/attempts and training resource schema.
begin;
create schema paid_iq_staging;
revoke all on schema paid_iq_staging from public, anon, authenticated, service_role;

-- Written only by the trusted database owner in fixtures. A reviewed verifier and
-- idempotent provisioning boundary must be designed before processing real payments.
create table paid_iq_staging.enrollments (
  profile_id uuid primary key references public.player_profiles(id) on delete cascade,
  tier text not null check(tier in ('foundation','fundamentals','position-development','elite-coaching')),
  state text not null check(state in ('pending','active','paused','ended')),
  access_started_at timestamptz,
  verified_at timestamptz,
  paid_until timestamptz,
  check(paid_until is null or isfinite(paid_until)),
  check(access_started_at is null or isfinite(access_started_at)),
  check(verified_at is null or isfinite(verified_at)),
  check(state <> 'active' or (
    access_started_at is not null and verified_at is not null and paid_until is not null
    and access_started_at <= verified_at and verified_at < paid_until
  ))
);

-- One stable resource per curriculum slot. Never derive indexes from mutable lesson titles.
create table paid_iq_staging.curriculum (
  ordinal integer primary key check(ordinal between 1 and 48),
  resource_id uuid unique not null references public.training_resources(id) on delete restrict
);
alter table paid_iq_staging.enrollments enable row level security;
alter table paid_iq_staging.curriculum enable row level security;
revoke all on all tables in schema paid_iq_staging from public, anon, authenticated, service_role;

-- Internal timing/quiz prerequisite only. A future reviewed wrapper must also check
-- caller/athlete access, enrollment policy, current age/consent, and publication at every entry.
create function paid_iq_staging.lesson_open(athlete uuid, lesson uuid, at_time timestamptz)
returns boolean language sql stable set search_path='' as $function$
  select coalesce((
    select target.ordinal <= 2 * (1 + (
      date_trunc('week', at_time at time zone 'America/Chicago')::date -
      date_trunc('week', enrollment.access_started_at at time zone 'America/Chicago')::date
    ) / 7)
    and not exists (
      select 1 from generate_series(1, 2 * ((target.ordinal - 1) / 2)) as required(ordinal)
      where not exists (
        select 1 from paid_iq_staging.curriculum prior
        join public.lesson_quiz_attempts attempt on attempt.resource_id = prior.resource_id
        where prior.ordinal = required.ordinal
          and attempt.profile_id = enrollment.profile_id
          and attempt.submitted_at >= enrollment.access_started_at
          and attempt.submitted_at <= at_time
          and jsonb_array_length(attempt.questions) > 0
          and attempt.correct between 0 and jsonb_array_length(attempt.questions)
          and attempt.correct * 5 >= jsonb_array_length(attempt.questions) * 4
      )
    )
    from paid_iq_staging.enrollments enrollment
    join paid_iq_staging.curriculum target on target.resource_id = lesson
    join public.training_resources resource on resource.id = target.resource_id
    join public.lesson_quiz_releases release on release.resource_id = target.resource_id
    join public.lesson_quiz_drafts draft on draft.resource_id = target.resource_id and draft.football_iq
    where enrollment.profile_id = athlete
      and enrollment.state = 'active'
      and at_time >= enrollment.access_started_at
      and at_time >= enrollment.verified_at
      and at_time < enrollment.paid_until
      and resource.status = 'published' and resource.review_stage = 'approved'
      and resource.visibility = 'member_only'
  ), false)
$function$;
revoke all on function paid_iq_staging.lesson_open(uuid,uuid,timestamptz)
  from public, anon, authenticated, service_role;
commit;
