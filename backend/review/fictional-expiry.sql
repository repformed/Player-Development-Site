-- Isolated staging only. Seed repformed_expiry_gateway in Vault separately
-- with this project's legacy anon JWT. Never supply a service key.
do $$ begin
 if exists(select from public.family_minor_profiles)
 or exists(select from public.profile_settings where under18_enabled or child_self_access_enabled)
 or (select count(*) from public.player_profiles p join auth.users u on p.owner_id=u.id
 where p.age_group='18+' and split_part(u.email,'@',2)='repformed-fixture.invalid')<>5
 or exists(select from storage.objects where bucket_id in ('family-practice-clips','athlete-review-videos'))
 then raise exception 'Expected empty isolated fixture staging';end if;
end $$;
create extension if not exists pg_cron;
create extension if not exists http with schema extensions;
select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'repformed_expiry_worker');

-- Pin the original fixture pairs. No new family is opted in by enrollment.
create table paid_iq_staging.expiry_fixtures as
 select p.id,p.owner_id from public.player_profiles p join auth.users u on p.owner_id=u.id
 where p.age_group='18+' and split_part(u.email,'@',2)='repformed-fixture.invalid';
alter table paid_iq_staging.expiry_fixtures enable row level security;
revoke all on paid_iq_staging.expiry_fixtures from public,anon,authenticated,service_role;
create table paid_iq_staging.retired_media (
 fingerprint bytea primary key, object_id uuid unique not null, claimed_at timestamptz default now(), removed_at timestamptz
);
alter table paid_iq_staging.retired_media enable row level security;
revoke all on paid_iq_staging.retired_media from public,anon,authenticated,service_role;

create function public.fixture_unused_path(bucket text,path text) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select from paid_iq_staging.retired_media where fingerprint=extensions.digest(bucket||'/'||path,'sha256'))
$$;
revoke all on function public.fixture_unused_path(text,text) from public,anon;
grant execute on function public.fixture_unused_path(text,text) to authenticated;
create policy "Never reuse retired media paths" on storage.objects as restrictive for insert to authenticated
 with check(bucket_id not in ('family-practice-clips','athlete-review-videos') or public.fixture_unused_path(bucket_id,name));
create policy "Never overwrite fixture uploads" on storage.objects as restrictive for update to authenticated
 using(bucket_id not in ('family-practice-clips','athlete-review-videos'))
 with check(bucket_id not in ('family-practice-clips','athlete-review-videos'));

create view paid_iq_staging.expiry_targets with(security_invoker=true) as
 select d.* from paid_iq_staging.media_cleanup_due d
 join paid_iq_staging.expiry_fixtures f on f.id::text=split_part(d.name,'/',case d.bucket_id when 'family-practice-clips' then 1 else 2 end)
 join public.player_profiles p on p.id=f.id and p.owner_id=f.owner_id
 join auth.users u on u.id=f.owner_id
 where p.age_group='18+' and split_part(u.email,'@',2)='repformed-fixture.invalid'
 and not exists(select from public.family_minor_profiles)
 and exists(select from public.profile_settings where not under18_enabled and not child_self_access_enabled)
 and not exists(select from public.profile_settings where under18_enabled or child_self_access_enabled)
 and ((d.bucket_id='family-practice-clips' and d.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$')
 or (d.bucket_id='athlete-review-videos' and split_part(d.name,'/',1)=p.owner_id::text
 and exists(select from public.athlete_video_reviews v where v.profile_id=p.id and v.asset_path=d.name and v.account_id=p.owner_id)));
revoke all on paid_iq_staging.expiry_targets from public,anon,authenticated,service_role;

create function public.fixture_expiry(run_key text, target uuid default null, confirm_removed boolean default false)
returns table(id uuid,bucket_id text,name text)
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from vault.decrypted_secrets s where s.name='repformed_expiry_worker' and decrypted_secret=run_key)
 then raise exception 'Denied' using errcode='42501';end if;
 if confirm_removed then
  update paid_iq_staging.retired_media r set removed_at=now() where r.object_id=target
  and not exists(select from storage.objects o where o.id=target or extensions.digest(o.bucket_id||'/'||o.name,'sha256')=r.fingerprint);
  if not found then raise exception 'Missing removal confirmation';end if;
  return;
 end if;
 if target is null then
  insert into paid_iq_staging.retired_media(fingerprint,object_id)
  select extensions.digest(t.bucket_id||'/'||t.name,'sha256'),t.id from paid_iq_staging.expiry_targets t
  order by t.created_at,t.id limit 5 on conflict do nothing;
 end if;
 return query select t.id,t.bucket_id,t.name from paid_iq_staging.expiry_targets t
 join paid_iq_staging.retired_media r on r.object_id=t.id and r.fingerprint=extensions.digest(t.bucket_id||'/'||t.name,'sha256')
 where r.removed_at is null and (target is null or t.id=target) order by t.created_at,t.id limit 5;
end $$;
revoke all on function public.fixture_expiry(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.fixture_expiry(text,uuid,boolean) to service_role;

create function paid_iq_staging.run_expiry() returns integer language plpgsql security definer set search_path='' as $$
declare gateway text; worker text; result extensions.http_response;
begin
 if not pg_try_advisory_xact_lock(78230219) then raise exception 'Already running';end if;
 select decrypted_secret into strict gateway from vault.decrypted_secrets where name='repformed_expiry_gateway';
 select decrypted_secret into strict worker from vault.decrypted_secrets where name='repformed_expiry_worker';
 perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','20000');
 select * into result from extensions.http(('POST','https://yerzoxhajfxwxtjmoisy.supabase.co/functions/v1/fictional-expiry',
 array[extensions.http_header('Authorization','Bearer '||gateway),extensions.http_header('apikey',gateway),
 extensions.http_header('x-run',worker)],'application/json','{}')::extensions.http_request);
 if result.status<>200 or (result.content::jsonb->>'removed') is null then raise exception 'Cleanup failed (%)',result.status;end if;
 return (result.content::jsonb->>'removed')::int;
end $$;
revoke all on function paid_iq_staging.run_expiry() from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
-- After deployment and smoke test, activate with:
-- select cron.schedule('repformed-fixture-expiry','17 * * * *','select paid_iq_staging.run_expiry()');
