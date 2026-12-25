-- Staging only. Retain old practice units and signatures for historical records.
alter table public.player_profiles drop constraint player_profiles_position_check,
 add constraint player_profiles_position_check check(position in ('Explore all positions','Quarterback','Running back','Tight end','Offensive line','Wide receiver','Defensive line','Linebacker','Safety','Cornerback','Kicker','Punter','Long snapper'));
CREATE OR REPLACE FUNCTION public.valid_training_content(d jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select jsonb_typeof(d) = 'object'
    and d->>'sport' = 'football'
    and length(btrim(d->>'title')) between 1 and 90
    and d->>'skill' in ('Coordination', 'Footwork', 'Ball skills', 'Game understanding')
    and jsonb_typeof(d->'ages') = 'array' and jsonb_array_length(d->'ages') between 1 and 4
    and not exists (select 1 from jsonb_array_elements_text(d->'ages') a where a not in ('5–7', '8–12', '13–17', '18+'))
    and jsonb_typeof(d->'levels') = 'array' and jsonb_array_length(d->'levels') between 1 and 3
    and not exists (select 1 from jsonb_array_elements_text(d->'levels') l where l not in ('New to the game', 'Building fundamentals', 'Experienced'))
    and jsonb_typeof(d->'positions') = 'array' and jsonb_array_length(d->'positions') <= 13
    and not exists (select 1 from jsonb_array_elements_text(d->'positions') p where p not in ('Explore all positions', 'Quarterback','Running back','Tight end','Offensive line','Wide receiver','Defensive line','Linebacker','Safety','Cornerback','Kicker','Punter','Long snapper'))
    and jsonb_typeof(d->'minutes') = 'number' and (d->>'minutes')::numeric between 1 and 20
    and jsonb_typeof(d->'steps') = 'array' and jsonb_array_length(d->'steps') between 1 and 100
    and not exists (select 1 from jsonb_array_elements(d->'steps') s where jsonb_typeof(s) <> 'string' or length(btrim(s #>> '{}')) not between 1 and 4000)
    and length((d->'steps')::text) <= 10000
    and jsonb_typeof(d->'equipment') = 'string' and length(d->>'equipment') <= 500
    and jsonb_typeof(d->'lesson') = 'string' and length(d->>'lesson') <= 2000
    and jsonb_typeof(d->'cue') = 'string' and length(d->>'cue') <= 500
    and d->>'kind' in ('movement', 'hands', 'read');
$function$;
CREATE OR REPLACE FUNCTION public.valid_workout_resources(resources uuid[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select resources is not null and cardinality(resources) between 1 and 12
 and cardinality(resources)=(select count(distinct x) from unnest(resources) x)
 and not exists(select 1 from unnest(resources) x where not exists(select 1 from public.training_resources r where r.id=x and r.status='published' and r.visibility='member_only' and (r.content->>'minutes')::numeric=trunc((r.content->>'minutes')::numeric)))
 and (select sum((r.content->>'minutes')::numeric) from public.training_resources r where r.id=any(resources))<=60
 and exists(select 1 from unnest(array['New to the game','Building fundamentals','Experienced']) experience,unnest(array['Explore all positions','Quarterback','Running back','Tight end','Offensive line','Wide receiver','Defensive line','Linebacker','Safety','Cornerback','Kicker','Punter','Long snapper']) position
 where not exists(select 1 from public.training_resources r where r.id=any(resources) and
 (r.review_stage is distinct from 'approved' or not ((r.content->'levels') ? experience) or (jsonb_array_length(r.content->'positions')>0 and not ((r.content->'positions') ? position)))));
$function$;
CREATE OR REPLACE FUNCTION public.fictional_practice_cards(target uuid)
 RETURNS TABLE(track text, wk integer, session_no integer, title text, steps text, checkpoint text, signed_at timestamp with time zone, can_sign boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pos text; package_name text; is_parent boolean; last_week int:=0; pair_no integer;
begin
 select p.position,d.title,p.owner_id=auth.uid() and public.current_account_role()='parent'
 into pos,package_name,is_parent from public.player_profiles p
 join public.delivery_client_settings c on c.client_id=p.owner_id and c.state='active'
 join public.delivery_athlete_settings a on a.profile_id=p.id and a.state='active'
 join public.delivery_packages d on d.id=a.package_id
 where p.id=target and p.age_group='18+' and public.can_view_athlete(target)
 and public.current_account_role() in ('parent','athlete')
 and not exists(select from public.family_minor_profiles m where m.profile_id=p.id)
 and d.title in ('Fundamentals','Position Development','Elite')
 and (exists(select from public.showcase_profiles s where s.id=p.id and s.owner_id=p.owner_id)
 or paid_iq_staging.current_tier(p.id)=case d.title when 'Fundamentals' then 'fundamentals'
 when 'Position Development' then 'position-development' when 'Elite' then 'elite-coaching' end);
 if not found or pos is null then return; end if;
 for pair_no in 1..24 loop
   exit when (select count(*) from fictional_iq.slots s
     where s.n in (pair_no*2-1,pair_no*2)
     and fictional_iq.open_slot(target,s.resource_id,now()))<>2;
   last_week:=pair_no;
 end loop;
 return query
 select u.track,w.n,b.n,u.title,
 case when w.n<=12 then case b.n when 1 then u.setup||'. Pause and check your position.'
 else u.setup||'. '||u.variation||'.' end
 else case b.n when 1 then 'Review the cue for '||prior.title||'. '||prior.setup||'. Reset completely. '||u.setup||'.'
 else 'Have a partner call one or two before you start. On one, use the first action. On two, add the second. First action: '||u.setup||'. Second action: '||u.variation||'.' end end,
 u.checkpoint,log.signed_at,is_parent
 from generate_series(1,last_week) w(n) cross join generate_series(1,2) b(n)
 join paid_iq_staging.practice_units u on u.unit=1+(w.n-1)%12
 join paid_iq_staging.practice_units prior on prior.track=u.track and prior.unit=1+(u.unit+10)%12
 left join paid_iq_staging.practice_log log on log.athlete=target and log.track=u.track and log.wk=w.n and log.session_no=b.n
 where u.track=case when pos in ('Offensive line','Defensive line','Long snapper') then 'Line movement' else 'Skill movement' end
 or (package_name in ('Position Development','Elite') and u.track=pos and pos in
 ('Quarterback','Running back','Tight end','Offensive line','Wide receiver','Defensive line','Linebacker','Safety','Cornerback','Kicker','Punter','Long snapper'))
 order by w.n desc,b.n,u.track like '%movement' desc;
end $function$;

update public.practice_catalog set positions=array['Wide receiver','Cornerback','Safety']::text[]
where id='receiver-window' and positions=array['Wide receiver','Defensive back']::text[];
