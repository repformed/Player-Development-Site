-- Only after fictional-practice-library.sql. Preserve all IQ fields and existing access checks.
begin;
alter function public.parent_iq_calendar(uuid) rename to fictional_calendar_before_cards;
revoke all on function public.fictional_calendar_before_cards(uuid) from public,anon,authenticated,service_role;
create function public.parent_iq_calendar(athlete uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare base jsonb;
begin
 base:=public.fictional_calendar_before_cards(athlete);
 if base is null then return null; end if;
 return base || jsonb_build_object('field_cards',coalesce((
  select jsonb_agg(jsonb_build_object('item',c.track||'/'||c.wk||'/'||c.session_no,
    'wk',c.wk,'title',case c.session_no when 1 then 'A · ' else 'B · ' end||c.title,
    'kind',case when c.track in ('Skill movement','Line movement') then 'Movement workout' else 'Position drill' end,
    'finished_at',c.signed_at) order by c.wk desc,c.session_no,c.track)
  from public.fictional_practice_cards(athlete) c where c.can_sign),'[]'::jsonb));
end $$;
revoke all on function public.parent_iq_calendar(uuid) from public,anon,authenticated,service_role;
grant execute on function public.parent_iq_calendar(uuid) to authenticated;
commit;
