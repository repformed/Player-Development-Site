-- Fictional staging only. Expire pending requests even if the parent never returns.
select cron.schedule('repformed-expire-fictional-parent-requests','*/5 * * * *',$cleanup$
delete from paid_iq_staging.parent_requests r
where r.opened_at <= now() - interval '24 hours'
and exists (select 1 from auth.users u where u.id=r.parent_id
 and u.email in ('stage-parent-a@repformed-fixture.invalid','stage-parent-b@repformed-fixture.invalid'));
$cleanup$);
