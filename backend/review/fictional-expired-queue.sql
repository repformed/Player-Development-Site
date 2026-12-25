-- Run after fictional-expiry.sql. Preserve feedback, delivered history and audit events.
-- The existing remove_video_service trigger cancels the unfinished request, freeing
-- its monthly slot, and detaches the service record from the expired upload.
create function paid_iq_staging.close_expired_review(path_hash bytea)
returns void language sql security definer set search_path='' as $$
 delete from public.athlete_video_reviews v
 using paid_iq_staging.expiry_fixtures f,paid_iq_staging.retired_media r
 where f.id=v.profile_id and f.owner_id=v.account_id and r.fingerprint=path_hash
 and r.removed_at is not null and r.fingerprint=extensions.digest('athlete-review-videos/'||v.asset_path,'sha256')
 and v.status in ('uploading','pending_parent','queued') and coalesce(v.feedback,'')='' and v.reviewed_at is null
 and not exists(select from storage.objects o where o.bucket_id='athlete-review-videos' and o.name=v.asset_path)
 and not exists(select from public.review_services s where s.video_id=v.id and s.state='delivered')
$$;
revoke all on function paid_iq_staging.close_expired_review(bytea) from public,anon,authenticated,service_role;

create function paid_iq_staging.on_expiry_confirmed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform paid_iq_staging.close_expired_review(new.fingerprint);
 return new;
end $$;
revoke all on function paid_iq_staging.on_expiry_confirmed() from public,anon,authenticated,service_role;
create trigger fixture_expired_queue after update of removed_at on paid_iq_staging.retired_media
 for each row when(old.removed_at is null and new.removed_at is not null)
 execute function paid_iq_staging.on_expiry_confirmed();

-- Reconcile previously confirmed pilot removals, including interrupted responses.
select paid_iq_staging.close_expired_review(fingerprint)
from paid_iq_staging.retired_media where removed_at is not null;
