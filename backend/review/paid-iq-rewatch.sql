-- Disposable paid-path review only. No migration, RPC replacement or client grant.
-- Requires the existing linked-athlete completion procedure as its write gate.
begin;
create function paid_iq_staging.rewatch(athlete uuid, lesson uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare started timestamptz;
begin
 select e.access_started_at into started
 from paid_iq_staging.enrollments e where e.profile_id=athlete
 for share;
 if started is null or paid_iq_staging.permitted(athlete,lesson) is not true
 then raise exception 'Lesson unavailable'; end if;
 -- The existing completion procedure enforces the current actor and records
 -- a first watch. Only a completion predating this enrollment needs updating.
 perform public.finish_lesson_video(athlete,lesson);
 update public.lesson_video_completions v set finished_at=now()
 where v.profile_id=athlete and v.resource_id=lesson and v.finished_at<started;
end $$;
revoke all on function paid_iq_staging.rewatch(uuid,uuid)
 from public,anon,authenticated,service_role;
commit;
