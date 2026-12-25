begin;
do $test$
declare p record; pos text; student uuid; wrong_parent uuid; expected int; n int; movement text;
begin
select owner_id into strict wrong_parent from public.player_profiles where nickname='Fixture 0';
if (select count(*) from public.player_profiles where nickname in ('Fixture 0','Fixture 1','Fixture 2','Fixture 3') and age_group='18+')<>4 then raise exception 'Missing fixtures';end if;
for p in select id,owner_id,nickname from public.player_profiles where nickname in ('Fixture 0','Fixture 1','Fixture 2','Fixture 3') loop
 perform set_config('request.jwt.claim.sub',p.owner_id::text,true);
 expected:=case p.nickname when 'Fixture 0' then 0 when 'Fixture 1' then 48 else 96 end;
 if public.fictional_practice_sign(p.id,'Skill movement',24,1) then raise exception 'early';end if;
 -- Copy the query into this session with a future clock. The public function never accepts a client clock.
 execute replace(replace(pg_get_functiondef('public.fictional_practice_cards(uuid)'::regprocedure),'public.fictional_practice_cards','pg_temp.practice_future'),'open_slot(target,s.resource_id,now())','open_slot(target,s.resource_id,now()+interval ''175 days'')');
 insert into public.lesson_quiz_attempts(profile_id,resource_id,questions,correct,submitted_at,started_at,answers)
 select p.id,q.resource_id,q.questions,4,now(),now()-interval '1 minute','[0,0,0,0,0]'::jsonb from public.lesson_quiz_releases q join fictional_iq.slots s using(resource_id);
 foreach pos in array array['Quarterback','Wide receiver','Running back','Offensive line','Defensive line','Linebacker','Defensive back','Fullback','Tight end','Cornerback','Safety','Kicker','Punter','Long snapper','Returner'] loop
 update public.player_profiles set position=pos where id=p.id;
 movement:=case when pos in ('Offensive line','Defensive line','Long snapper') then 'Line movement' else 'Skill movement' end;
 select count(distinct (c.wk,c.session_no,c.track)) into n from pg_temp.practice_future(p.id) c
 where c.track in (movement,pos) and c.can_sign and length(c.steps)>25 and length(c.checkpoint)>8;
 if n<>expected or (select count(*) from pg_temp.practice_future(p.id))<>expected then raise exception 'wrong track % % %',p.nickname,pos,n;end if;
 set local role authenticated;
 if (select count(*) from public.fictional_practice_cards(p.id) where wk=1 and track in (movement,pos))<>expected/24 then raise exception 'current week';end if;
 reset role;
 end loop;
 if p.nickname='Fixture 3' then
 if not public.fictional_practice_sign(p.id,pos,1,1) or not public.fictional_practice_sign(p.id,pos,1,1) or public.fictional_practice_sign(p.id,'Quarterback',1,1) or public.fictional_practice_sign(p.id,pos,25,1)
 then raise exception 'signature';end if;
 select athlete_user_id into strict student from public.family_athlete_links where profile_id=p.id and revoked_at is null;
 perform set_config('request.jwt.claim.sub',student::text,true);
 set local role authenticated;
 if (select count(*) from public.fictional_practice_cards(p.id) where signed_at is not null)<>1 or public.fictional_practice_sign(p.id,pos,1,2) then raise exception 'athlete rights'; end if;
 perform set_config('request.jwt.claim.sub',wrong_parent::text,true);
 if exists(select from public.fictional_practice_cards(p.id)) or public.fictional_practice_sign(p.id,pos,1,2) then raise exception 'household leak';end if;
 reset role;
 end if;
end loop;
end $test$;
select '60 combinations passed' as result;
rollback;
