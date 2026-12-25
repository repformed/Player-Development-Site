-- Fictional adults on isolated staging only. Existing four media examples stay separate.
begin;
do $$ begin
 if exists(select from public.player_profiles where age_group is distinct from '18+' or nickname not in ('Fixture 0','Fixture 1','Fixture 2','Fixture 3','Fictional hosted checkout QA'))
 or (select count(*) from public.showcase_profiles)<>4 then raise exception 'Wrong staging population'; end if;
end $$;
create table paid_iq_staging.practice_units (
 track text, unit int check(unit between 1 and 12), title text not null, setup text not null,
 variation text not null, checkpoint text not null, primary key(track,unit), unique(track,title)
);
create table paid_iq_staging.practice_log (
 athlete uuid references public.player_profiles(id) on delete cascade,
 track text, wk int check(wk between 1 and 24), session_no int check(session_no in (1,2)),
 signed_at timestamptz not null default now(), primary key(athlete,track,wk,session_no)
);
alter table paid_iq_staging.practice_units enable row level security;
alter table paid_iq_staging.practice_log enable row level security;
revoke all on paid_iq_staging.practice_units,paid_iq_staging.practice_log from public,anon,authenticated,service_role;
insert into paid_iq_staging.practice_units values
('Skill movement',1,'Ready base','Straddle a flat line with soft knees and eyes up','Step out of the stance and rebuild it facing the other way','Feet land under the hips without a shuffle'),
('Skill movement',2,'First step','Walk off the line with a short lead step','Start on the opposite foot and stop on step two','Chest stays over the base'),
('Skill movement',3,'Quiet stop','Walk three steps and settle inside a marked box','Approach the box from an angle','Both feet stay in the box'),
('Skill movement',4,'Side travel','Step toward a side marker and bring the trail foot along','Return to center before changing sides','Feet stay apart'),
('Skill movement',5,'Turn to space','Open one foot toward a side gate and walk through','Face forward again at the far marker','Knees follow the toes'),
('Skill movement',6,'Receive high','Hold a soft ball at chest height and move both hands around it','Use a short self toss and gather it in front','Ball stays in view until secured'),
('Skill movement',7,'Receive low','Lower the ball to thigh height and cup it with little fingers close','Gather a slowly rolling ball with both hands','Hands get under the ball'),
('Skill movement',8,'Cover the ball','Fit the ball between fingertips, forearm, upper arm and ribs','Use the free hand to cover the nose while walking','No daylight at the elbow'),
('Skill movement',9,'Switch in space','Hold the ball with both hands and transfer across the chest at a stop','Walk around a marker before stopping to switch','Both hands overlap during the switch'),
('Skill movement',10,'Change pace','Alternate short and normal walking steps between two lines','Finish with two short steps inside the gate','No reaching with the heel'),
('Skill movement',11,'See the field','Walk a straight lane and name a color on the sideline','Look back to the front marker before stopping','Feet stay inside the lane'),
('Skill movement',12,'Combine the skills','Walk out, stop and gather a soft self toss','Secure the ball and exit through a side gate','Ball is covered before the exit'),
('Line movement',1,'Stance reset','Set feet just outside the hips and bend gently at knees and hips','Stand up and rebuild the base from a side approach','Both heels stay quiet and eyes stay up'),
('Line movement',2,'Hip hinge','Stand a handspan from a wall and reach hips back toward it','Repeat away from the wall with hands at the ribs','Spine stays long without rounding'),
('Line movement',3,'Weight shift','Move weight from one foot to the other inside a wide base','Pause over each foot before returning to center','Knees stay over toes'),
('Line movement',4,'Two rail walk','Walk forward with each foot on its own imaginary rail','Walk two steps and freeze before resetting','Feet never meet'),
('Line movement',5,'First two steps','Take a short forward step from a two point stance','Add a second step underneath the hips','Head height stays steady'),
('Line movement',6,'Diagonal gain','Step toward a flat marker just outside one toe','Bring the trail foot forward on its own track','Lead foot stops under the knee'),
('Line movement',7,'Lateral base','Move one shoe width sideways then replace the back foot','Travel two steps and pause facing forward','Shoulders stay level'),
('Line movement',8,'Hands ready','Lift open hands from ribs toward an imaginary chest plate','Return one hand at a time while keeping elbows soft','Elbows stay inside the frame'),
('Line movement',9,'Independent hands','Keep both palms up and bring one elbow back to the ribs','Replace that palm as the other returns','One hand stays in place'),
('Line movement',10,'Short retreat','Take a small step back into clear space and restore the base','Add a second step along the same rail','No foot crosses behind the other'),
('Line movement',11,'Mirror the gap','Face two markers and move one step toward a called side','Return to the midpoint and reset the hands','Belt stays between the feet'),
('Line movement',12,'Feet with hands','Walk two rails and show palms on step two','Move diagonally and show palms on balance','Hands move without a forward lunge'),
('Quarterback',1,'Receive the snap','Start with hands presented and bring an imaginary snap to the chest','Pick up a soft ball from a waist high stand and find the far marker','Eyes return up with two hands on ball'),
('Quarterback',2,'Grip reset','Rest fingers across the laces without squeezing','Move from a two hand carry to the grip at a stop','Grip settles without looking down'),
('Quarterback',3,'Set the platform','Stand sideways to a target with feet under shoulders','Rebuild the base toward a second target','Front shoulder points to the chosen target'),
('Quarterback',4,'Pocket entry','Walk back one short step in a clear lane with both hands on the ball','Set the back foot and gather into a balanced throwing base','Feet finish apart'),
('Quarterback',5,'Quick delivery','Make a slow empty hand throwing motion toward a chest high spot','Step softly toward the spot before the motion','Finish balanced with no extra step'),
('Quarterback',6,'Mesh point','Open toward a side marker and present the ball with both hands','Ride the ball past the marker and tuck it back','Ball stays in both hands through the fake'),
('Quarterback',7,'Play fake','Show the ball toward a run lane and return it to the ribs','Turn eyes toward a marked target after the fake','Ball returns before the reset'),
('Quarterback',8,'Climb the pocket','Walk forward between two flat edge markers','Reset to face the original target after one step up','Feet never click together'),
('Quarterback',9,'Slide and reset','Move sideways one short step while facing downfield','Slide the other way and set before a dry throw','Shoulders stay quiet during travel'),
('Quarterback',10,'Read the flat','Label two targets short and deep and locate the short one','Look deep first then find the short outlet','Feet align to the final read'),
('Quarterback',11,'Rollout balance','Walk to the edge with the ball against the chest','Square to a target and stop before miming a pass','Both feet settle before release'),
('Quarterback',12,'Pre snap plan','Point to the center, a wide target and an outlet','Call the first read then walk through a reset to the outlet','Name the outlet without dropping the ball'),
('Wide receiver',1,'Release stance','Place the front foot just behind a line with hands relaxed','Leave on a hand signal and walk two steps','No backward rock before the start'),
('Wide receiver',2,'Straight stem','Walk upfield between two parallel markers','Look inside while staying on the stem','Shoulders stay pointed upfield'),
('Wide receiver',3,'Outside release','Step around the outside edge of a flat marker','Return to the original path beyond the marker','No extra loop into the sideline'),
('Wide receiver',4,'Inside release','Step across the inside edge of a marker without contact','Get vertical by the second marker','First turn is tight to the marker'),
('Wide receiver',5,'Breakdown','Shorten the last two steps before a route marker','Settle facing the ball at the mark','Hips settle before the turn'),
('Wide receiver',6,'Slant path','Walk three steps then angle toward an inside gate','Show both hands on the new path','Exit points across the field'),
('Wide receiver',7,'Out route','Walk to a depth marker and turn toward the sideline','Finish at the same depth while looking inside','No drift back upfield'),
('Wide receiver',8,'Curl window','Walk to a marker, settle and face back toward the passer','Take one step back toward an imaginary throw','Chest shows to the passer'),
('Wide receiver',9,'Catch away','Lift both hands to meet a soft self toss in front','Gather and tuck before taking a step','Ball stays off the chest until caught'),
('Wide receiver',10,'Sideline control','Walk beside a line and stop with both feet in bounds','Gather a soft ball then turn toward the field','Neither foot touches the line'),
('Wide receiver',11,'Find grass','Set two markers as defenders and stop between them','Raise a hand then settle facing the passer','A clear throwing lane stays open'),
('Wide receiver',12,'Route finish','Name the depth and break direction before walking the route','Secure a ball at the finish and take two upfield steps','Ball is tucked before turning'),
('Running back',1,'Backfield alignment','Mark an imaginary center and stand two steps behind it','Offset one step and point to the intended gap','Hips face the line'),
('Running back',2,'Pocket for the handoff','Raise the near elbow and place the far palm near the waist','Fit a soft ball into the pocket and cover it','Top arm matches the passer side'),
('Running back',3,'Track the mesh','Walk along a line with the pocket ready','Close both arms around the ball at the mesh marker','Feet continue on the same track'),
('Running back',4,'Inside aiming point','Mark a guard and walk toward the inside edge','Stop before the line and point through the opening','Feet stay on the aiming line'),
('Running back',5,'Press the gap','Walk directly at an open lane between markers','Delay the turn until the final approach step','No early sideways drift'),
('Running back',6,'One cut','Shorten the approach and step toward the open gate','Straighten for two walking steps after the turn','Only one change of direction'),
('Running back',7,'Follow the puller','Trace a curved path one step behind an imaginary lead blocker','Square up through the inside edge of a gate','No overlap with the lead path'),
('Running back',8,'Protect in traffic','Cover both ends of the ball before entering a narrow lane','Keep two hands on until clear of the lane','Elbows stay close'),
('Running back',9,'Check protection','Point to the nearest inside gap then scan outward','Step into the first marked threat lane and stop well short','Inside gap is checked first'),
('Running back',10,'Outlet route','Check inside then walk to a short flat marker','Turn toward the passer with hands visible','Chest faces the passer at the outlet'),
('Running back',11,'Boundary carry','Stop and secure the ball in the arm nearest the sideline','Walk the line with the free hand covering the ball','Ball stays away from the inside marker'),
('Running back',12,'Finish the run','Name the aiming point and walk the track with the ball','Make one cut then cover the ball through the finish','Finish square and under control'),
('Offensive line',1,'Identify the front','Place markers for center and guard and point to the A gap','Add a tackle and identify the B gap on the same side','Name the two linemen bordering each gap'),
('Offensive line',2,'Playside count','Mark a playside A gap threat as zero','Add B and C gap threats and count one and two','Count gaps before naming defenders'),
('Offensive line',3,'Base start','Set a balanced two point stance opposite a flat marker','Take two short steps toward the near half of the marker','Second foot replaces the base'),
('Offensive line',4,'Reach track','Step diagonally toward the outside half of a marked defender','Bring the second foot through without crossing','Near knee tracks the near edge'),
('Offensive line',5,'Inside zone fit','Point to the playside gap then step to the near number in air','Show two open hands inside the imaginary frame','Eyes stay up and elbows stay close'),
('Offensive line',6,'Combo spacing','Mark a teammate and a defender with flat discs and identify the shared gap','Walk into the near half leaving room for the teammate','No step enters the teammate lane'),
('Offensive line',7,'Backside cutoff','Mark the backside A gap for a guard and gain ground toward it','Move to tackle alignment and trace the B gap track','First step protects the assigned gap'),
('Offensive line',8,'Down block angle','Identify an inside marker and turn the lead foot toward its near edge','Walk the angle and stop before the marker','Inside space closes without lunging'),
('Offensive line',9,'Pull path','Step away from a line and turn toward the next gap','Walk around a flat guard marker then square up','Trail foot clears the marker'),
('Offensive line',10,'Pass set','Mark an outside threat and take a short kick step','Slide the inside foot to restore the base','Inside foot stays between threat and passer'),
('Offensive line',11,'Independent punch','Set hands near ribs and extend one open palm into air','Replace that hand while keeping the other ready','Shoulders stay behind the knees'),
('Offensive line',12,'Call and execute','Call the playside gap and point to the assigned threat','Walk the opening two steps and show hand position','Finish in the named gap with a stable base'),
('Defensive line',1,'Shade alignment','Mark a guard and align over the outside half','Move to the inside shade and name the adjacent gap','Alignment matches the named shoulder'),
('Defensive line',2,'Read the ball','Watch a partner move a soft ball from a distance','Step only when the ball moves and ignore a voice cue','Feet stay still through the false cue'),
('Defensive line',3,'First step through','Face a gap between two markers and take one short step','Add a second step through the lane','Hips travel forward without rising early'),
('Defensive line',4,'Near hand ready','Reach an open palm toward the near edge of an imaginary blocker','Return the hand and reset the feet','Elbow stays slightly bent'),
('Defensive line',5,'Stay square','Face a line and shuffle one shoe width with a marked block path','Return to the original gap without crossing','Chest stays toward the line'),
('Defensive line',6,'Down block read','Point to an inside moving guard marker and name the space behind it','Step toward the vacated lane and stop square','Eyes stay on the open lane'),
('Defensive line',7,'Set the edge','Mark the end of the line and take an outside alignment','Walk forward keeping the outside arm free','Outside foot stays beyond the marker'),
('Defensive line',8,'Trace the runner','Identify the near hip of an imaginary runner moving away','Walk a diagonal path toward a flat intercept mark','Path closes ground without overrunning'),
('Defensive line',9,'Rush lane','Mark a passer and two boundaries for one lane','Walk to passer depth and stop outside the passer marker','No crossing into a teammate lane'),
('Defensive line',10,'Clear the hands','Make a short swipe through empty space with the near hand','Step past a flat marker and return the hand to ready','Feet keep moving during the swipe'),
('Defensive line',11,'Screen recognition','Identify a retreating blocker cue and stop the upfield walk','Turn toward the marked short outlet and point','Eyes return to the outlet before pursuit'),
('Defensive line',12,'Gap to pursuit','Call the starting shade and assigned gap','Walk through the gap and redirect at a runner cue','First two steps honor the original gap'),
('Linebacker',1,'Box alignment','Place guard markers and stand at depth behind one gap','Shift one gap and identify the new guard key','Both guard and ball are visible'),
('Linebacker',2,'Read step','Take one short step as a guard marker moves','Stop with the second foot under the hips','Shoulders stay square'),
('Linebacker',3,'Shuffle fit','Move one gap sideways along a line','Square to the opening and take a controlled step forward','Feet stay separate'),
('Linebacker',4,'Inside fit','Point to the A gap between center and guard','Walk downhill and stop on the near side of the gap','Entry stays inside the guard'),
('Linebacker',5,'Outside fit','Point to the gap outside the tackle','Walk to an outside leverage mark and settle','Outside shoulder remains free'),
('Linebacker',6,'Pull read','Trace an imaginary guard moving across the formation','Shuffle behind the line to a new gap marker','Depth remains constant through the shuffle'),
('Linebacker',7,'Backfield flow','Read the marked runner path after checking the guard','Walk toward a point ahead of the near hip','Angle meets the track without trailing it'),
('Linebacker',8,'Pass drop','Open toward a hash marker and walk to a short zone','Turn square to the passer at the landmark','Eyes return to the passer'),
('Linebacker',9,'Wall the window','Locate an inside receiver marker and a passer marker','Walk to a point between them with no contact','Body interrupts the marked throwing line'),
('Linebacker',10,'Match the flat','Read a back moving out toward the sideline','Walk to an inside leverage marker and face the target','Stay between target and middle'),
('Linebacker',11,'Close on a throw','Start square in a zone and identify a called target','Walk down the throwing line and stop before the target','First step points toward the catch point'),
('Linebacker',12,'Run or pass','Read a forward or retreating guard signal','Walk to the fit or drop landmark and explain the choice','Landmark matches the initial signal'),
('Defensive back',1,'Cushion','Stand three walking steps from a receiver marker','Reset at the same depth after a short side shift','Distance stays constant'),
('Defensive back',2,'Inside leverage','Set the inside foot just inside a receiver marker','Move the marker wider and rebuild inside leverage','Inside path stays protected'),
('Defensive back',3,'Controlled pedal','Check the lane behind then take two short backward steps','Set both feet and point to the receiver','No heel click or backward lean'),
('Defensive back',4,'Open the gate','Turn the hip toward a side marker without crossing the feet','Walk along the new path and look across the near shoulder','Head stays level through the turn'),
('Defensive back',5,'Break forward','Start at a cushion marker and settle the feet','Drive one walking step toward a short throw marker','First step gains ground toward the target'),
('Defensive back',6,'Break inside','Identify the inside route window','Turn toward the window and walk two steps on its line','Feet follow the chosen angle'),
('Defensive back',7,'Outside turn','Set a sideline marker and open toward the boundary','Walk beside the route lane while leaving it empty','No step crosses the receiver path'),
('Defensive back',8,'Zone landmark','Walk to a flat zone marker with eyes toward the passer','Point to both a short and deep threat before settling','Both threats remain in view'),
('Defensive back',9,'Deep safety angle','Align between two deep markers and name the wider threat','Walk to a point deeper than the called route','Stay behind the deepest marker'),
('Defensive back',10,'Play the ball','Stand still and follow a small soft self toss into both hands','Secure it and turn toward open space','Eyes track the ball all the way in'),
('Defensive back',11,'Contain in space','Mark an alley between a runner path and the sideline','Walk to the outside edge and stop before the path','Outside shoulder stays free'),
('Defensive back',12,'Coverage call','Name leverage and cushion before a marked route','Walk the turn and point to the final coverage landmark','End on the called side of the route');
-- Gate each pair on the same release date and prior quiz passes as Football IQ.
create function public.fictional_practice_cards(target uuid)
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
 where u.track=case when pos in ('Offensive line','Defensive line') then 'Line movement' else 'Skill movement' end
 or (package_name in ('Position Development','Elite') and u.track=pos and pos in
 ('Quarterback','Wide receiver','Running back','Offensive line','Defensive line','Linebacker','Defensive back'))
 order by w.n desc,b.n,u.track like '%movement' desc;
end $$;
create function public.fictional_practice_sign(target uuid,chosen_track text,chosen_week int,chosen_session int)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.fictional_practice_cards(target) c where c.can_sign and c.track=chosen_track and c.wk=chosen_week and c.session_no=chosen_session)
 then return false; end if;
 insert into paid_iq_staging.practice_log(athlete,track,wk,session_no)
 values(target,chosen_track,chosen_week,chosen_session) on conflict do nothing;
 return true;
end $$;
revoke all on function public.fictional_practice_cards(uuid),public.fictional_practice_sign(uuid,text,int,int) from public,anon,authenticated,service_role;
grant execute on function public.fictional_practice_cards(uuid),public.fictional_practice_sign(uuid,text,int,int) to authenticated;
commit;
