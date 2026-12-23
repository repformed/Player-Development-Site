begin;
do $$ begin
 if (select count(*) from paid_iq_staging.practice_units)<>108 or exists(select from public.player_profiles where age_group is distinct from '18+') then raise exception 'Isolated staging only';end if;
end $$;
alter table public.player_profiles drop constraint player_profiles_position_check,
 add constraint player_profiles_position_check check(position in ('Explore all positions','Quarterback','Wide receiver','Running back','Offensive line','Defensive line','Linebacker','Defensive back','Fullback','Tight end','Cornerback','Safety','Kicker','Punter','Long snapper','Returner'));
insert into paid_iq_staging.practice_units values
('Fullback',1,'Depth behind the passer','Line up behind a center marker and locate both A gaps','Shift to an offset alignment while keeping the same depth','Hips stay square to the line'),
('Fullback',2,'First downhill step','Take one short step toward the assigned gap','Add a second step without turning the shoulders','Both steps travel toward the gap'),
('Fullback',3,'Lead track','Walk through two flat guard markers ahead of an imaginary runner','Stop a step past the gate and name the next landmark','Runner lane stays clear behind you'),
('Fullback',4,'Inside out scan','Find the first inside threat marker','Move the eyes one gap wider and point to the nearest unclaimed mark','Inside space is checked before the edge'),
('Fullback',5,'Insert angle','Identify a flat linebacker marker beyond the gap','Walk through the gap and stop short with hands ready','Approach stays on the assigned side'),
('Fullback',6,'Kick out path','Mark the last player on the line and walk toward the inside half','Stop before the edge and show open palms in air','Inside running lane stays clear'),
('Fullback',7,'Split flow','Start offset and walk behind the line toward the opposite edge','Square to a flat end marker and pause','Path clears the mesh point'),
('Fullback',8,'Short carry','Build a handoff pocket at a fixed mesh point','Cover the ball with both arms before entering the lane','Near elbow is up at the exchange'),
('Fullback',9,'Play action sell','Walk a lead path with empty hands','Stop at a protection landmark and locate the passer','Run and fake share the same first step'),
('Fullback',10,'Flat release','Scan inside before releasing toward the sideline','Turn to the ball and settle in space','Eyes find the passer before hands rise'),
('Fullback',11,'Check through','Walk to a protection marker and count one beat','Release through a clear middle window and face back','Protection check happens first'),
('Fullback',12,'Lead or carry','Name a lead path and a short carry path','Take the called path and explain who follows','Finish matches the called job'),
('Tight end',1,'Attached alignment','Set a flat tackle mark and take a stance just outside it','Step off the line into a wing alignment','Name on or off the line before moving'),
('Tight end',2,'Edge gap','Identify the space between tackle and tight end','Point to the outside gap and name the widest threat','Inside and outside spaces are distinct'),
('Tight end',3,'Base footwork','Step toward the near edge of a flat marker','Add the second step with hands inside the frame','Feet stay under the shoulders'),
('Tight end',4,'Reach edge','Step diagonally toward the outside marker','Bring the trail foot along and finish square','Outside path stays covered'),
('Tight end',5,'Release seam','Walk past an end marker into a vertical lane','Show hands after clearing the first marker','Stem stays straight upfield'),
('Tight end',6,'Cross the formation','Point to a safe lane behind the line','Walk across to the other edge and reset','Clear the backfield mesh point'),
('Tight end',7,'Chip and release','Pause at a flat edge marker with palms ready','Withdraw hands and walk to a short outlet','No contact or lunge at the edge'),
('Tight end',8,'Hook window','Walk to the space between two linebacker marks','Turn toward the passer and settle with hands visible','Both markers stay outside the catch window'),
('Tight end',9,'Stick route','Mark a short vertical stem and an outside exit','Stop at the stem mark then step toward the exit','Turn begins at the chosen depth'),
('Tight end',10,'Low catch','Cup a soft ball in front of the thighs','Gather it to the ribs before turning upfield','Hands secure the ball before turning'),
('Tight end',11,'Wing motion','Walk parallel to the line from a wing alignment','Stop at the opposite tackle and identify the new gap','Depth stays constant across the formation'),
('Tight end',12,'Run or route','Call out the edge landmark and seam landmark','Take the opening two steps for the called job','Footwork shows the correct assignment'),
('Cornerback',1,'Receiver split','Mark the sideline and an outside receiver','Point to the space available for an outside route','Eyes locate both marks before moving'),
('Cornerback',2,'Inside shade','Line up one small step inside a receiver marker','Rebuild the same relationship at a wider split','Inside release lane stays covered'),
('Cornerback',3,'Outside shade','Align on the outside edge of a flat route mark','Move one step toward the sideline with an imaginary release','Outside shoulder stays free'),
('Cornerback',4,'Cushion control','Set a three step cushion and check behind you','Walk back two short steps while tracking a forward cue','No long backward reaches'),
('Cornerback',5,'Mirror release','Face the receiver lane with a balanced base','Shuffle one step toward the first release mark','No crossing the route lane'),
('Cornerback',6,'Open and carry','Turn toward a vertical route marker','Walk alongside its path and look toward the near hip','No contact with the route'),
('Cornerback',7,'Slant response','Point to the inside break point on a marked slant','Walk to a point between passer and route','First step gains inside space'),
('Cornerback',8,'Out response','Locate the sideline before opening to the boundary','Walk toward the catch point without crossing the route','Finish inside the boundary'),
('Cornerback',9,'Zone eyes','Set a short outside zone and identify the passer','Point to a deeper receiver before returning eyes to the flat','Both threats are accounted for'),
('Cornerback',10,'High ball position','Stand balanced under a low soft self toss','Gather with both hands above the chest and tuck','Feet stay on the ground'),
('Cornerback',11,'Perimeter support','Mark the outside edge of a run alley','Walk toward the outside hip landmark and stop','Keep the boundary side protected'),
('Cornerback',12,'Route recognition','Name the cushion and leverage before a cue','Walk the first two steps for a vertical or inside release','First turn agrees with the cue'),
('Safety',1,'Deep middle','Place two wide markers and stand centered behind them','Shift one step toward the wider side and reset','Both markers stay in view'),
('Safety',2,'Split field','Choose a half of the field and mark its midpoint','Walk to a deep landmark inside that half','Stay between the sideline and middle'),
('Safety',3,'Read the near slot','Locate the second receiver from the sideline','Track a vertical or short release with a pointing hand','Name the correct receiver first'),
('Safety',4,'Depth first','Take two small steps back after checking the space','Open toward a called side while keeping depth','No forward drift on the turn'),
('Safety',5,'Overlap angle','Mark a deep outside route and start inside it','Walk toward a point beyond the route marker','Angle stays deeper than the route'),
('Safety',6,'Crossing exchange','Label two crossing receiver paths with flat markers','Call the new threat entering your half','Eyes return to the new path'),
('Safety',7,'Post help','Identify a route bending toward the middle','Walk to the deep side of the marked break','Stay above the post landmark'),
('Safety',8,'Alley support','Locate the space between inside pursuit and contain','Walk down the alley and stop before the runner mark','Finish inside the outside support marker'),
('Safety',9,'Cutback responsibility','Mark a runner path going away from you','Shuffle down to the backside window and pause','No crossing past the cutback lane'),
('Safety',10,'Communicate motion','Count receivers to each side before motion','Move one marker across and call the new count','Both counts reflect the move'),
('Safety',11,'Intercept and secure','Track a short self toss from a balanced stance','Gather, cover and turn away from the marked traffic','Two hands control the catch'),
('Safety',12,'Deep or downhill','Read a deep route cue without surrendering depth','Use a confirmed run cue to walk toward the alley','Move downhill only after the run cue'),
('Kicker',1,'Target line','Place a flat tee marker and point to a target straight ahead','Walk the target line and look back toward the tee','Target and tee share one line'),
('Kicker',2,'Approach map','Walk back from the tee to a comfortable start spot','Add a small sideways offset and mark both feet','Return to the same start spot'),
('Kicker',3,'Settle before approach','Stand relaxed and name the target','Use a quiet breath before taking the first step','No extra shuffle before starting'),
('Kicker',4,'Walking rhythm','Walk from the start mark toward an empty tee spot','Repeat with an even count for the steps','Last step stays controlled'),
('Kicker',5,'Plant landmark','Place the non kicking foot beside an empty tee mark','Walk in and freeze before any swing','Plant toes point toward the target'),
('Kicker',6,'Support balance','Stand at the plant mark with soft knees','Lift the other heel and hold for one count','No sideways hop'),
('Kicker',7,'Foot path','Trace the kicking foot slowly along a line without a ball','Stop just past the empty tee mark and reset','Foot travels toward the target'),
('Kicker',8,'Finish direction','Point to a second marker beyond the tee','Walk through toward that marker without kicking','Finish remains on the target line'),
('Kicker',9,'Holder cue','Locate a flat hold spot and wait for a partner signal','Walk to plant position after the ready cue','Approach waits for the signal'),
('Kicker',10,'Hash adjustment','Set the tee marker off center and redraw the target line','Rebuild the start spot for that new line','Approach follows the new angle'),
('Kicker',11,'Reset after delay','Set the approach and wait for a stop cue','Step away then rebuild from the target line','Same foot marks after the reset'),
('Kicker',12,'Routine rehearsal','Name the target, start and plant marks','Walk the whole approach with no ball or kick','Finish balanced beside the tee'),
('Punter',1,'Receiving base','Face an imaginary snap with open hands at chest height','Gather a soft ball at the center of the body','Hands move toward the ball'),
('Punter',2,'Find the seam','Hold the ball with both hands and locate a seam','Rotate it into the same grip without dropping the eyes for long','Ball stays level in front'),
('Punter',3,'Carry shelf','Hold a soft ball over the kicking side with hands relaxed','Move one walking step without changing its angle','Nose stays steady'),
('Punter',4,'First step','Take one comfortable step toward a far target','Repeat with the ball on the carry shelf','Step stays on the target line'),
('Punter',5,'Walk to plant','Mark a short approach and a support foot spot','Walk from the catch position to the mark and pause','Support foot finishes beside the ball line'),
('Punter',6,'Stationary drop','Release a soft ball onto a flat marked spot with both feet still','Repeat from the carry shelf and let the ball settle','No toss upward or kick'),
('Punter',7,'Drop alignment','Place a marker below the kicking side hand','Lower the ball slowly toward it without a swing','Ball stays over the marked track'),
('Punter',8,'Catch and reset','Gather an imaginary off center snap with two hands','Return the ball to the carry shelf before stepping','Ball is controlled before movement'),
('Punter',9,'Directional setup','Point to a wide target before receiving the ball','Turn the feet toward that target and walk two steps','Steps match the selected lane'),
('Punter',10,'Clear the space','Mark the protected approach lane and identify its edges','Walk to the end of the lane with hands on the ball','No side drift through the lane'),
('Punter',11,'Coverage transition','Set the ball down and identify a coverage landmark','Walk into the lane while looking for the return marker','Start only when the path is clear'),
('Punter',12,'Operation sequence','Call catch, set and drop from a still start','Walk through the sequence with a soft ball and no kick','Drop happens after the base settles'),
('Long snapper',1,'Set the ball','Place a soft ball on the ground with its long axis on a line','Reset it from a standing start and check its angle','Ball points down the marked lane'),
('Long snapper',2,'Hand placement','Hold a soft ball at waist height with the throwing hand on the laces','Set the other hand as a guide on the far side','Guide hand does not twist the nose'),
('Long snapper',3,'Balanced stance','Set feet around a wide flat lane with comfortable knee bend','Hinge slightly with hands resting on thighs then stand','Weight remains balanced'),
('Long snapper',4,'Target check','Stand upright and turn to identify an empty target lane','Face forward and point along the marked line','Check the lane before taking a stance'),
('Long snapper',5,'Dry reach','Reach both hands toward a raised ball on a low stand','Pause and return upright without snapping','Back stays long and neck relaxed'),
('Long snapper',6,'Guide release','At waist height trace both hands along the ball line','Open the guide hand without twisting the ball','Both palms follow the same lane'),
('Long snapper',7,'Quiet base','Hold a comfortable two point stance for one count','Move hands back toward the hips in air and stand','Feet stay planted'),
('Long snapper',8,'Short operation','Mark a short snap lane with two flat markers','Name the holder target and rehearse the grip above the waist','Name the destination before the motion'),
('Long snapper',9,'Punt operation','Point out a deeper target in the same empty lane','Rehearse the grip and call the longer operation','Distinguish holder from punter depth'),
('Long snapper',10,'Protection reset','Start upright after an imaginary snap and show hands','Take two short rail steps without contact','Base returns before travel'),
('Long snapper',11,'Coverage release','Locate the assigned lane after a reset','Walk straight through two markers and stop','Stay inside the called lane'),
('Long snapper',12,'Call and reset','Identify whether the call is for a holder or punter','Check alignment, show the grip and return upright','Rehearsal ends without a blind throw'),
('Returner',1,'Field landmarks','Name the nearest sideline and end line from a flat catch marker','Face upfield and point to the middle','Both boundaries are located before the catch'),
('Returner',2,'Ready hands','Stand balanced with palms ready for a low soft self toss','Gather at chest height and bring the ball to the ribs','Eyes stay with the ball'),
('Returner',3,'Move under control','Walk one step to a side marker and settle','Gather a soft self toss after the feet settle','No drifting during the catch'),
('Returner',4,'Call for space','Name the catch spot and call for teammates to clear','Wait for a partner to confirm from outside the lane','Catch space stays empty'),
('Returner',5,'No touch cue','Mark a rolling ball path and stand clear','Point teammates away from the lane on a leave cue','Feet remain outside the path'),
('Returner',6,'Secure before turning','Gather a soft ball facing the starting marker','Cover the near end and turn toward a return gate','No turn before the tuck'),
('Returner',7,'Find the lane','Place two return gates and mark one closed','Walk through the open lane with the ball covered','Eyes identify the open gate first'),
('Returner',8,'Follow a lead mark','Trace a path one step behind an imaginary lead blocker','Walk through the inside edge of the return gate','Keep clear of the lead path'),
('Returner',9,'One decisive cut','Approach the first gate with a short walking stride','Turn once toward a second open lane and square up','No extra sideways steps'),
('Returner',10,'Sideline awareness','Walk parallel to a boundary with the ball on the boundary side','Point inside and step into open space','Foot stays inside the line'),
('Returner',11,'Traffic cover','Mark a narrow lane and cover the ball with both arms','Walk through and stop beyond the lane','Both ends stay protected'),
('Returner',12,'Return decision','Call catch or leave from a marked return position','Walk through the choice using a soft ball already in hand or a clear lane','The call comes before any movement');
-- Gate each pair on the same release date and prior quiz passes as Football IQ.
create or replace function public.fictional_practice_cards(target uuid)
returns table(track text,wk int,session_no int,title text,steps text,checkpoint text,signed_at timestamptz,can_sign boolean)
language plpgsql stable security definer set search_path='' as $$
declare pos text; package_name text; is_parent boolean; last_week int:=0; lesson uuid;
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
 for lesson in select s.resource_id from fictional_iq.slots s where s.n%2=0 order by s.n loop
   exit when fictional_iq.open_slot(target,lesson,now()) is not true;
   last_week:=last_week+1;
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
 ('Quarterback','Wide receiver','Running back','Offensive line','Defensive line','Linebacker','Defensive back','Fullback','Tight end','Cornerback','Safety','Kicker','Punter','Long snapper','Returner'))
 order by w.n desc,b.n,u.track like '%movement' desc;
end $$;
commit;
