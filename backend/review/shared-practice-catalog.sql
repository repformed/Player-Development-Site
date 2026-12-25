-- Keep the legacy array format for clients that still read it.
update public.practice_catalog set ages=array['5–7','8–12','13–17','18+']::text[]
where id in ('field-vision','little-steps','mirror','qb-reset','ready-reset',
 'receiver-window','shape-game','soft-hands-young','tracking','walk-the-line')
and ages is distinct from array['5–7','8–12','13–17','18+']::text[];

update public.practice_catalog set positions=array['Wide receiver','Cornerback','Safety']::text[]
where id='receiver-window' and positions=array['Wide receiver','Defensive back']::text[];
