-- Requires four durable Dec 21 adult links. Returns the original state after the test.
-- Run only in the isolated fictional project. All work happens inside
-- a subtransaction that must roll back. No passwords, tokens or sessions.
do $test$
declare
  ids uuid[]; parents uuid[]; players uuid[]; staff uuid; lessons uuid[];
  observed jsonb; before_tests jsonb; blocked int:=0; a jsonb; choices jsonb; incorrect jsonb;
  i int; j int; k int; denials int:=0; submits int:=0; linked int:=0; revoked int:=0; foreign_denied int:=0; lower_scores int:=0;
begin
  if (select count(*) from auth.users) <> 7
    or (select count(*) from auth.users where email in ('stage-owner@repformed-fixture.invalid','stage-parent-a@repformed-fixture.invalid','stage-parent-b@repformed-fixture.invalid'))<>3
    or (select count(*) from public.player_profiles)<>4
    or (select count(*) from public.player_profiles where nickname in ('Fixture 0','Fixture 1','Fixture 2','Fixture 3') and age_group='18+')<>4
    or exists(select 1 from public.family_minor_profiles)
    or (select count(*) from public.family_athlete_links where revoked_at is null)<>4
    or (select count(*) from public.family_athlete_controls where self_recording_allowed)<>4
    or exists(select 1 from public.lesson_quiz_releases)
    or (select count(*) from public.lesson_quiz_attempts)<>8
    or (select count(*) from public.training_resources)<>2
    or (select count(*) from public.training_resources where status='draft' and visibility='member_only' and id in ('90000000-0000-4000-8000-000000000030','90000000-0000-4000-8000-000000000031'))<>2
    then raise exception 'Unexpected stage'; end if;
  select array_agg(id order by nickname), array_agg(owner_id order by nickname) into players,parents from public.player_profiles;
  select id into strict staff from auth.users where email='stage-owner@repformed-fixture.invalid';
  select array_agg(id order by id) into lessons from public.training_resources;
  begin
    select array_agg(u.id order by p.nickname) into ids
      from public.family_athlete_links f join public.player_profiles p on p.id=f.profile_id
      join auth.users u on u.id=f.athlete_user_id join public.member_accounts a on a.user_id=u.id
      where f.revoked_at is null and a.account_type='adult' and u.raw_app_meta_data->>'fixture'='dec21-adult'
        and u.email='stage-dec21-'||right(p.nickname,1)||'@athletes.repformed.invalid';
    if coalesce(cardinality(ids),0) <> 4 then raise exception 'Wrong linked accounts'; end if;
    perform set_config('request.jwt.claim.sub',staff::text,true);
    set local role authenticated;
    select jsonb_agg(to_jsonb(g) order by nickname,ordinal) into before_tests from public.lesson_quiz_grades(null,null) g;
    if jsonb_array_length(before_tests)<>8 then raise exception 'Unexpected grade baseline'; end if;
    reset role;
    update public.training_resources set status='published',review_stage='approved' where id=any(lessons);
    insert into public.lesson_quiz_releases(resource_id,questions,revision) select resource_id,questions,revision from public.lesson_quiz_drafts where resource_id=any(lessons);
    set local role authenticated;
    for i in 1..4 loop
      perform set_config('request.jwt.claim.sub',parents[i]::text,true);
      for k in 1..4 loop
        if parents[k]=parents[i] then continue; end if;
        begin
          perform public.set_athlete_permission(players[k],true,0);
          raise exception 'Foreign permission allowed';
        exception when raise_exception then if sqlerrm<>'Only this athlete’s parent account can change permission.' then raise; end if; foreign_denied:=foreign_denied+1; end;
        begin
          perform public.remove_athlete_access(players[k]);
          raise exception 'Foreign revocation allowed';
        exception when raise_exception then if sqlerrm<>'Only the parent or linked adult athlete can remove this connection.' then raise; end if; foreign_denied:=foreign_denied+1; end;
      end loop;
      if (public.family_profile_state(players[i])->>'has_link')::boolean is distinct from true then raise exception 'No link'; end if;
      perform set_config('request.jwt.claim.sub',ids[i]::text,true);
      linked:=linked+1;
      if public.current_account_role() is distinct from 'athlete' or (public.athlete_account_context()->>'linked_profile_id')::uuid is distinct from players[i] then raise exception 'Missing linked role'; end if;
      if (select count(*) from public.profile_lesson_quizzes(players[i]))<>2 then raise exception 'Wrong lesson count'; end if;
      for k in 1..4 loop
        if k=i then continue; end if;
        if public.can_view_athlete(players[k]) or exists(select 1 from public.athlete_iq_progress(players[k])) or exists(select 1 from public.lesson_quiz_grades(players[k],null)) then raise exception 'Unexpected shared results'; end if;
        begin
          if exists(select 1 from public.profile_lesson_quizzes(players[k])) then raise exception 'Unexpected shared quiz list'; end if;
        exception when raise_exception then if sqlerrm<>'This athlete is unavailable.' then raise; end if; end;
        begin
          perform public.start_lesson_quiz(players[k],lessons[1]);
          raise exception 'Unexpected shared quiz';
        exception when raise_exception then if sqlerrm<>'Linked athlete required' then raise; end if; denials:=denials+1; end;
      end loop;
      for j in 1..2 loop
        perform public.finish_lesson_video(players[i],lessons[j]);
        perform public.finish_lesson_video(players[i],lessons[j]);
        a:=public.start_lesson_quiz(players[i],lessons[j]);
        if a->>'id' is null or jsonb_array_length(a->'questions')<>5 or exists(select 1 from jsonb_array_elements(a->'questions') e where e ?| array['answer','feedback']) then raise exception 'Unexpected questions'; end if;
        if (public.start_lesson_quiz(players[i],lessons[j])->>'id') is distinct from (a->>'id') then raise exception 'Pending attempt changed'; end if;
        for k in 1..4 loop
          if k=i then continue; end if;
          perform set_config('request.jwt.claim.sub',ids[k]::text,true);
          begin
            perform public.submit_lesson_quiz((a->>'id')::uuid,'[0,0,0,0,0]'::jsonb);
            raise exception 'Wrong athlete submitted';
          exception when raise_exception then if sqlerrm<>'Linked athlete required' then raise; end if; blocked:=blocked+1; end;
        end loop;
        perform set_config('request.jwt.claim.sub',ids[i]::text,true);
        reset role;
        select jsonb_agg(e->'answer' order by n), jsonb_agg(1-(e->>'answer')::int order by n) into choices,incorrect
          from public.lesson_quiz_releases r, jsonb_array_elements(r.questions) with ordinality q(e,n) where r.resource_id=lessons[j];
        set local role authenticated;
        if public.submit_lesson_quiz((a->>'id')::uuid,choices) is distinct from 5 then raise exception 'Invalid first grade'; end if;
        if public.submit_lesson_quiz((a->>'id')::uuid,incorrect) is distinct from 5 then raise exception 'Lost retry'; end if;
        submits:=submits+1;
        a:=public.start_lesson_quiz(players[i],lessons[j]);
        if public.submit_lesson_quiz((a->>'id')::uuid,incorrect) is distinct from 0 then raise exception 'Invalid second grade'; end if;
        if not exists(select 1 from public.athlete_iq_progress(players[i]) where resource_id=lessons[j] and watched and best_percent=100) then raise exception 'Lost progress'; end if;
        lower_scores:=lower_scores+1;
      end loop;
    end loop;
    for i in 1..4 loop
      perform set_config('request.jwt.claim.sub',ids[i]::text,true);
      if (select count(distinct profile_id) from public.lesson_quiz_grades(null,null))<>1 then raise exception 'Athlete scope'; end if;
      perform set_config('request.jwt.claim.sub',parents[i]::text,true);
      if (select count(distinct profile_id) from public.lesson_quiz_grades(null,null))<>2 then raise exception 'Parent scope'; end if;
    end loop;
    perform set_config('request.jwt.claim.sub',staff::text,true);
    if (select count(*) from (select profile_id,resource_id from public.lesson_quiz_grades(null,null) group by profile_id,resource_id having max(correct)=5) g)<>8 then raise exception 'Missing owner grade'; end if;
    select jsonb_agg(to_jsonb(g) order by nickname,ordinal,submitted_at) into observed from public.lesson_quiz_grades(null,null) g;
    for i in 1..4 loop
      perform set_config('request.jwt.claim.sub',parents[i]::text,true);
      perform public.remove_athlete_access(players[i]);
      perform set_config('request.jwt.claim.sub',ids[i]::text,true);
      if public.can_view_athlete(players[i]) or exists(select 1 from public.lesson_quiz_grades(players[i],null)) then raise exception 'Revocation failed'; end if;
      revoked:=revoked+1;
    end loop;
    reset role;
    if (select count(*) from public.lesson_quiz_attempts)<>24 or (select count(*) from public.lesson_video_completions)<>8 then raise exception 'Duplicate saves'; end if;
    raise exception using errcode='ZQ001',message='Discard test';
  exception when sqlstate 'ZQ001' then
    if sqlerrm<>'Discard test' then raise; end if;
  end;
  if (select count(*) from auth.users)<>7 or (select count(*) from public.lesson_quiz_attempts)<>8 or exists(select 1 from public.lesson_quiz_releases) or (select count(*) from public.family_athlete_links where revoked_at is null)<>4 then raise exception 'Rollback invariant'; end if;
  perform set_config('qa.before',before_tests::text,true);
  perform set_config('qa.after',observed::text,true);
  perform set_config('qa.results',jsonb_build_object('links',linked,'revoked',revoked,'blocked_foreign_controls',foreign_denied,'blocked_sibling_starts',denials,'retry_pairs',submits,'lower_retakes',lower_scores,'blocked_cross_submissions',blocked,'rolled_back',true)::text,true);
end $test$;
select current_setting('qa.results')::jsonb as checks, current_setting('qa.before')::jsonb as baseline,current_setting('qa.after')::jsonb as retakes;
