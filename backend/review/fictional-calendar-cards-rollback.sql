begin;
do $qa$
declare target uuid; owner_user uuid; outsider uuid; base jsonb; updated jsonb;
begin
 select id,owner_id into strict target,owner_user from public.player_profiles where nickname='Fixture 3';
 select owner_id into strict outsider from public.player_profiles where nickname='Fixture 0';
 perform set_config('request.jwt.claim.sub',owner_user::text,true);
 base:=public.fictional_calendar_before_cards(target);
 set local role authenticated;
 if not public.fictional_practice_sign(target,'Quarterback',1,1) then raise exception 'parent';end if;
 updated:=public.parent_iq_calendar(target);
 if updated is null or updated-'field_cards' is distinct from base
 or (select count(*) from jsonb_array_elements(updated->'field_cards') c where c->>'wk'='1')<>4
 or (select count(*) from jsonb_array_elements(updated->'field_cards') c where c->>'finished_at' is not null)<>1
 then raise exception 'invalid calendar';end if;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 if public.parent_iq_calendar(target) is not null then raise exception 'cross-household data';end if;
 reset role;
end $qa$;
select 'calendar complete' as result;
rollback;
