-- Only the two existing fictional staging lessons. Run in one transaction.
-- Preserve the current grade query and access list, including all filters.
-- Resolve the known fixture slots once, so a later rename cannot change them.
do $stage$
declare first_id uuid; second_id uuid;
begin
 if current_user <> 'postgres' or (select count(*) from auth.users)<>3
 or (select count(*) from auth.users where email in ('stage-owner@repformed-fixture.invalid','stage-parent-a@repformed-fixture.invalid','stage-parent-b@repformed-fixture.invalid'))<>3
 or (select count(*) from public.player_profiles)<>4
 or (select count(*) from public.lesson_quiz_attempts)<>8
 or (select count(distinct resource_id) from public.lesson_quiz_attempts)<>2
 or (select count(*) from public.account_roles)<>3
 then raise exception 'Unrecognized fictional staging fixture'; end if;
 if pg_get_functiondef('public.lesson_quiz_grades(uuid,uuid)'::regprocedure) is distinct from $expected$CREATE OR REPLACE FUNCTION public.lesson_quiz_grades(athlete uuid, lesson uuid)
 RETURNS TABLE(nickname text, profile_id uuid, title text, submitted_at timestamp with time zone, correct integer, total integer, review jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.nickname,a.profile_id,r.content->>'title',a.submitted_at,a.correct,jsonb_array_length(a.questions),
 '[]'::jsonb
 from public.lesson_quiz_attempts a join public.player_profiles p on p.id=a.profile_id join public.training_resources r on r.id=a.resource_id
 where a.submitted_at is not null and (athlete is null or a.profile_id=athlete) and (lesson is null or a.resource_id=lesson)
 and (public.can_view_athlete(a.profile_id) or public.operational_staff_eligible(auth.uid(),a.profile_id)
      or (public.current_account_role()='owner' and not public.account_is_closing(auth.uid())
          and not public.account_is_closing(p.owner_id) and exists (
            select 1 from public.showcase_profiles s join auth.users u on u.id=auth.uid()
            where s.id=p.id and s.owner_id=p.owner_id and u.email_confirmed_at is not null)))
 order by a.correct::numeric/nullif(jsonb_array_length(a.questions),0) desc nulls last,a.submitted_at desc,a.id
$function$
$expected$
 or not exists(select 1 from pg_proc where oid='public.lesson_quiz_grades(uuid,uuid)'::regprocedure
 and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 then raise exception 'Report definition or grants changed';end if;
 select distinct r.id into strict first_id from public.training_resources r join public.lesson_quiz_attempts a on a.resource_id=r.id
 where r.content->>'title'='Repformed Football IQ | Lesson 1: Stage Footwork';
 select distinct r.id into strict second_id from public.training_resources r join public.lesson_quiz_attempts a on a.resource_id=r.id
 where r.content->>'title'='Repformed Football IQ | Lesson 2: Stage Leverage';
 -- PostgreSQL requires recreating a table-returning function to append columns.
 -- RESTRICT fails safely if any dependent object has appeared.
 drop function public.lesson_quiz_grades(uuid,uuid) restrict;
 execute format($definition$CREATE OR REPLACE FUNCTION public.lesson_quiz_grades(athlete uuid, lesson uuid)
 RETURNS TABLE(nickname text, profile_id uuid, title text, submitted_at timestamp with time zone, correct integer, total integer, review jsonb, resource_id uuid, ordinal integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select p.nickname,a.profile_id,r.content->>'title',a.submitted_at,a.correct,jsonb_array_length(a.questions),
 '[]'::jsonb, a.resource_id,
 case a.resource_id when %L::uuid then 1 when %L::uuid then 2 end
 from public.lesson_quiz_attempts a join public.player_profiles p on p.id=a.profile_id join public.training_resources r on r.id=a.resource_id
 where a.submitted_at is not null and (athlete is null or a.profile_id=athlete) and (lesson is null or a.resource_id=lesson)
 and (public.can_view_athlete(a.profile_id) or public.operational_staff_eligible(auth.uid(),a.profile_id)
      or (public.current_account_role()='owner' and not public.account_is_closing(auth.uid())
          and not public.account_is_closing(p.owner_id) and exists (
            select 1 from public.showcase_profiles s join auth.users u on u.id=auth.uid()
            where s.id=p.id and s.owner_id=p.owner_id and u.email_confirmed_at is not null)))
 order by a.correct::numeric/nullif(jsonb_array_length(a.questions),0) desc nulls last,a.submitted_at desc,a.id
$function$
$definition$,first_id,second_id);
 revoke all on function public.lesson_quiz_grades(uuid,uuid) from public,anon,authenticated,service_role;
 grant execute on function public.lesson_quiz_grades(uuid,uuid) to authenticated;
 if not exists(select 1 from pg_proc where oid='public.lesson_quiz_grades(uuid,uuid)'::regprocedure
 and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 then raise exception 'Access list changed';end if;
end $stage$;
do $verify$
declare f record; actual jsonb; expected jsonb; lesson_id uuid; profile uuid; n int; viewer_count int:=0;
begin
 for f in select user_id,role from public.account_roles loop
  if f.role not in ('owner','parent') then raise exception 'Unexpected role'; end if;
  select jsonb_agg(jsonb_build_array(p.nickname,a.profile_id,r.content->>'title',a.submitted_at,a.correct,jsonb_array_length(a.questions),'[]'::jsonb,a.resource_id,
    case when r.content->>'title'='Repformed Football IQ | Lesson 1: Stage Footwork' then 1 else 2 end) order by a.profile_id,a.resource_id)
  into expected from public.lesson_quiz_attempts a join public.player_profiles p on a.profile_id=p.id
  join public.training_resources r on a.resource_id=r.id where f.role='owner' or p.owner_id=f.user_id;
  perform set_config('request.jwt.claim.sub',f.user_id::text,true);
  set local role authenticated;
  select jsonb_agg(jsonb_build_array(g.nickname,g.profile_id,g.title,g.submitted_at,g.correct,g.total,g.review,g.resource_id,g.ordinal) order by g.profile_id,g.resource_id)
  into actual from public.lesson_quiz_grades(null,null) g;
  reset role;
  if actual is distinct from expected or jsonb_array_length(actual) is distinct from (case f.role when 'owner' then 8 else 4 end) then raise exception 'Grade mismatch'; end if;
  for profile,lesson_id in select distinct profile_id,resource_id from public.lesson_quiz_attempts loop
    set local role authenticated;
    select count(*) into n from public.lesson_quiz_grades(profile,lesson_id) g where g.profile_id=profile and g.resource_id=lesson_id;
    reset role;
    if n<>(case when f.role='owner' or exists(select 1 from public.player_profiles where id=profile and owner_id=f.user_id) then 1 else 0 end)
    then raise exception 'Wrong household or lesson'; end if;
  end loop;
  viewer_count:=viewer_count+1;
 end loop;
 if viewer_count<>3 then raise exception 'Missing fixture caller';end if;
end $verify$;
notify pgrst,'reload schema';
