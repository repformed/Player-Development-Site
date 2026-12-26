-- Repformed fictional staging only. Abort on any unexpected source change.
do $solo$
declare n integer;
begin
  if (select prosrc from pg_proc where oid='public.fictional_practice_cards(uuid)'::regprocedure)
    is distinct from $original$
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
 'Practice solo. Imagine the ball, players and field lines. Call your own cues. ' || case when w.n<=12 then case b.n when 1 then u.setup||'. Pause and check your position.'
 else u.setup||'. '||u.variation||'.' end
 else case b.n when 1 then 'Review the cue for '||prior.title||'. '||prior.setup||'. Reset completely. '||u.setup||'.'
 else 'Choose one or two and say it aloud before you start. On one, use the first action. On two, add the second. First action: '||u.setup||'. Second action: '||u.variation||'.' end end,
 u.checkpoint,log.signed_at,is_parent
 from generate_series(1,last_week) w(n) cross join generate_series(1,2) b(n)
 join paid_iq_staging.practice_units u on u.unit=1+(w.n-1)%12
 join paid_iq_staging.practice_units prior on prior.track=u.track and prior.unit=1+(u.unit+10)%12
 left join paid_iq_staging.practice_log log on log.athlete=target and log.track=u.track and log.wk=w.n and log.session_no=b.n
 where u.track=case when pos in ('Offensive line','Defensive line','Long snapper') then 'Line movement' else 'Skill movement' end
 or (package_name in ('Position Development','Elite') and u.track=pos and pos in
 ('Quarterback','Running back','Tight end','Offensive line','Wide receiver','Defensive line','Linebacker','Safety','Cornerback','Kicker','Punter','Long snapper'))
 order by w.n desc,b.n,u.track like '%movement' desc;
end $original$ then
    raise exception 'Unexpected practice function version';
  end if;
  update paid_iq_staging.practice_units u
  set setup=v.new_setup, variation=v.new_variation, checkpoint=v.new_check
  from (values
  ('Cornerback', 1, 'Receiver split', 'Picture the sideline and an outside receiver', 'Point to the space available for an outside route', 'Eyes locate both marks before moving', 'Mark the sideline and an outside receiver', 'Point to the space available for an outside route', 'Eyes locate both marks before moving'),
  ('Cornerback', 2, 'Inside shade', 'Line up one small step inside an imaginary receiver', 'Rebuild the same relationship at a wider split', 'Inside release lane stays covered', 'Line up one small step inside a receiver marker', 'Rebuild the same relationship at a wider split', 'Inside release lane stays covered'),
  ('Cornerback', 3, 'Outside shade', 'Align on the outside edge of a route landmark', 'Move one step toward the sideline with an imaginary release', 'Outside shoulder stays free', 'Align on the outside edge of a flat route mark', 'Move one step toward the sideline with an imaginary release', 'Outside shoulder stays free'),
  ('Cornerback', 6, 'Open and carry', 'Turn to follow a receiver going straight upfield', 'Walk alongside its path and look toward the near hip', 'No contact with the route', 'Turn toward a vertical route marker', 'Walk alongside its path and look toward the near hip', 'No contact with the route'),
  ('Cornerback', 10, 'High ball position', 'Look just above eye level and picture a pass arriving', 'Reach with both hands and tuck the imaginary catch', 'Feet stay on the ground', 'Stand balanced under a low soft self toss', 'Gather with both hands above the chest and tuck', 'Feet stay on the ground'),
  ('Cornerback', 11, 'Perimeter support', 'Picture the outside edge of a run alley', 'Walk toward the outside hip landmark and stop', 'Keep the boundary side protected', 'Mark the outside edge of a run alley', 'Walk toward the outside hip landmark and stop', 'Keep the boundary side protected'),
  ('Defensive line', 1, 'Shade alignment', 'Picture a guard and align over the outside half', 'Move to the inside shade and name the adjacent gap', 'Alignment matches the named shoulder', 'Mark a guard and align over the outside half', 'Move to the inside shade and name the adjacent gap', 'Alignment matches the named shoulder'),
  ('Defensive line', 2, 'Read the ball', 'Picture a snap and say set without moving your feet', 'Say snap and take one short step only on that word', 'Feet stay still through the false cue', 'Watch a partner move a soft ball from a distance', 'Step only when the ball moves and ignore a voice cue', 'Feet stay still through the false cue'),
  ('Defensive line', 3, 'First step through', 'Face a gap between two spots and take one short step', 'Add a second step through the lane', 'Hips travel forward without rising early', 'Face a gap between two markers and take one short step', 'Add a second step through the lane', 'Hips travel forward without rising early'),
  ('Defensive line', 6, 'Down block read', 'Picture the guard moving inside and name the space left open', 'Step toward the vacated lane and stop square', 'Eyes stay on the open lane', 'Point to an inside moving guard marker and name the space behind it', 'Step toward the vacated lane and stop square', 'Eyes stay on the open lane'),
  ('Defensive line', 7, 'Set the edge', 'Picture the end of the line and take an outside alignment', 'Walk forward keeping the outside arm free', 'Outside foot stays beyond the spot', 'Mark the end of the line and take an outside alignment', 'Walk forward keeping the outside arm free', 'Outside foot stays beyond the marker'),
  ('Defensive line', 8, 'Trace the runner', 'Identify the near hip of an imaginary runner moving away', 'Walk a diagonal path toward a intercept point', 'Path closes ground without overrunning', 'Identify the near hip of an imaginary runner moving away', 'Walk a diagonal path toward a flat intercept mark', 'Path closes ground without overrunning'),
  ('Defensive line', 9, 'Rush lane', 'Picture a passer between two lane lines', 'Walk to passer depth and stop outside the passer', 'No crossing into a teammate lane', 'Mark a passer and two boundaries for one lane', 'Walk to passer depth and stop outside the passer marker', 'No crossing into a teammate lane'),
  ('Defensive line', 10, 'Clear the hands', 'Make a short swipe through empty space with the near hand', 'Step past a spot and return the hand to ready', 'Feet keep moving during the swipe', 'Make a short swipe through empty space with the near hand', 'Step past a flat marker and return the hand to ready', 'Feet keep moving during the swipe'),
  ('Kicker', 1, 'Target line', 'Picture a tee at your feet and point to a target straight ahead', 'Walk the target line and look back toward the tee', 'Target and tee share one line', 'Place a flat tee marker and point to a target straight ahead', 'Walk the target line and look back toward the tee', 'Target and tee share one line'),
  ('Kicker', 2, 'Approach map', 'Walk back from an imaginary tee to a comfortable start spot', 'Add a small sideways offset and remember where both feet land', 'Return to the same start spot', 'Walk back from the tee to a comfortable start spot', 'Add a small sideways offset and mark both feet', 'Return to the same start spot'),
  ('Kicker', 8, 'Finish direction', 'Point to a second spot beyond the tee', 'Walk through toward that spot without kicking', 'Finish remains on the target line', 'Point to a second marker beyond the tee', 'Walk through toward that marker without kicking', 'Finish remains on the target line'),
  ('Kicker', 9, 'Holder cue', 'Picture the hold spot and pause until you say ready', 'Walk to plant position after the ready cue', 'Approach waits for the signal', 'Locate a flat hold spot and wait for a partner signal', 'Walk to plant position after the ready cue', 'Approach waits for the signal'),
  ('Kicker', 10, 'Hash adjustment', 'Picture the tee off center and trace the new target line in the air', 'Rebuild the start spot for that new line', 'Approach follows the new angle', 'Set the tee marker off center and redraw the target line', 'Rebuild the start spot for that new line', 'Approach follows the new angle'),
  ('Line movement', 2, 'Hip hinge', 'Stand with soft knees and ease your hips back a few inches', 'Return upright and repeat with hands at your ribs', 'Spine stays long without rounding', 'Stand a handspan from a wall and reach hips back toward it', 'Repeat away from the wall with hands at the ribs', 'Spine stays long without rounding'),
  ('Line movement', 6, 'Diagonal gain', 'Step toward a spot just outside one toe', 'Bring the trail foot forward on its own track', 'Lead foot stops under the knee', 'Step toward a flat marker just outside one toe', 'Bring the trail foot forward on its own track', 'Lead foot stops under the knee'),
  ('Line movement', 11, 'Mirror the gap', 'Face two spots and move one step toward a called side', 'Return to the midpoint and reset the hands', 'Belt stays between the feet', 'Face two markers and move one step toward a called side', 'Return to the midpoint and reset the hands', 'Belt stays between the feet'),
  ('Linebacker', 1, 'Box alignment', 'Picture two guards and stand at depth behind one gap', 'Shift one gap and identify the new guard key', 'Point to both guards and the snap spot', 'Place guard markers and stand at depth behind one gap', 'Shift one gap and identify the new guard key', 'Both guard and ball are visible'),
  ('Linebacker', 2, 'Read step', 'Take one short step as you picture a guard moving', 'Stop with the second foot under the hips', 'Shoulders stay square', 'Take one short step as a guard marker moves', 'Stop with the second foot under the hips', 'Shoulders stay square'),
  ('Linebacker', 6, 'Pull read', 'Trace an imaginary guard moving across the formation', 'Shuffle behind the line to a new gap spot', 'Depth remains constant through the shuffle', 'Trace an imaginary guard moving across the formation', 'Shuffle behind the line to a new gap marker', 'Depth remains constant through the shuffle'),
  ('Linebacker', 8, 'Pass drop', 'Open toward the nearest hash and walk to a short zone', 'Turn square to the passer at the landmark', 'Eyes return to the passer', 'Open toward a hash marker and walk to a short zone', 'Turn square to the passer at the landmark', 'Eyes return to the passer'),
  ('Linebacker', 9, 'Wall the window', 'Picture an inside receiver and a passer', 'Walk to a point between them with no contact', 'Body interrupts the marked throwing line', 'Locate an inside receiver marker and a passer marker', 'Walk to a point between them with no contact', 'Body interrupts the marked throwing line'),
  ('Linebacker', 10, 'Match the flat', 'Read a back moving out toward the sideline', 'Walk to an inside leverage spot and face the target', 'Stay between target and middle', 'Read a back moving out toward the sideline', 'Walk to an inside leverage marker and face the target', 'Stay between target and middle'),
  ('Long snapper', 1, 'Set the ball', 'Point to a spot on the ground and trace the long axis of an imaginary ball', 'Stand tall and point along that same path again', 'Your finger points down the target lane', 'Place a soft ball on the ground with its long axis on a line', 'Reset it from a standing start and check its angle', 'Ball points down the marked lane'),
  ('Long snapper', 2, 'Hand placement', 'At waist height curve your snapping hand around imaginary laces', 'Show where your guide hand sits on the far side', 'Guide hand does not twist the nose', 'Hold a soft ball at waist height with the throwing hand on the laces', 'Set the other hand as a guide on the far side', 'Guide hand does not twist the nose'),
  ('Long snapper', 5, 'Dry reach', 'Start upright and reach both hands forward at waist height', 'Pause and bring them back without snapping', 'Back stays long and neck relaxed', 'Reach both hands toward a raised ball on a low stand', 'Pause and return upright without snapping', 'Back stays long and neck relaxed'),
  ('Long snapper', 8, 'Short operation', 'Picture a short lane leading to the holder', 'Name the holder target and rehearse the grip above the waist', 'Name the destination before the motion', 'Mark a short snap lane with two flat markers', 'Name the holder target and rehearse the grip above the waist', 'Name the destination before the motion'),
  ('Long snapper', 11, 'Coverage release', 'Locate the assigned lane after a reset', 'Walk straight between the lane edges and stop', 'Stay inside the called lane', 'Locate the assigned lane after a reset', 'Walk straight through two markers and stop', 'Stay inside the called lane'),
  ('Offensive line', 1, 'Identify the front', 'Picture a center and a guard and point to the A gap', 'Add a tackle and identify the B gap on the same side', 'Name the two linemen bordering each gap', 'Place markers for center and guard and point to the A gap', 'Add a tackle and identify the B gap on the same side', 'Name the two linemen bordering each gap'),
  ('Offensive line', 2, 'Playside count', 'Picture a playside A gap threat as zero', 'Add B and C gap threats and count one and two', 'Count gaps before naming defenders', 'Mark a playside A gap threat as zero', 'Add B and C gap threats and count one and two', 'Count gaps before naming defenders'),
  ('Offensive line', 3, 'Base start', 'Set a balanced two point stance opposite an imaginary defender', 'Take two short steps toward the near half of the defender', 'Second foot replaces the base', 'Set a balanced two point stance opposite a flat marker', 'Take two short steps toward the near half of the marker', 'Second foot replaces the base'),
  ('Offensive line', 6, 'Combo spacing', 'Picture a teammate and a defender and identify the shared gap', 'Walk into the near half leaving room for the teammate', 'No step enters the teammate lane', 'Mark a teammate and a defender with flat discs and identify the shared gap', 'Walk into the near half leaving room for the teammate', 'No step enters the teammate lane'),
  ('Offensive line', 7, 'Backside cutoff', 'Picture the backside A gap for a guard and gain ground toward it', 'Move to tackle alignment and trace the B gap track', 'First step protects the assigned gap', 'Mark the backside A gap for a guard and gain ground toward it', 'Move to tackle alignment and trace the B gap track', 'First step protects the assigned gap'),
  ('Offensive line', 8, 'Down block angle', 'Identify an inside spot and turn the lead foot toward its near edge', 'Walk the angle and stop before the spot', 'Inside space closes without lunging', 'Identify an inside marker and turn the lead foot toward its near edge', 'Walk the angle and stop before the marker', 'Inside space closes without lunging'),
  ('Offensive line', 9, 'Pull path', 'Step away from a line and turn toward the next gap', 'Walk around an imaginary guard then square up', 'Trail foot clears the spot', 'Step away from a line and turn toward the next gap', 'Walk around a flat guard marker then square up', 'Trail foot clears the marker'),
  ('Offensive line', 10, 'Pass set', 'Picture an outside threat and take a short kick step', 'Slide the inside foot to restore the base', 'Inside foot stays between threat and passer', 'Mark an outside threat and take a short kick step', 'Slide the inside foot to restore the base', 'Inside foot stays between threat and passer'),
  ('Punter', 1, 'Receiving base', 'Face an imaginary snap with open hands at chest height', 'Bring both hands to the middle as if receiving the snap', 'Hands move toward the ball', 'Face an imaginary snap with open hands at chest height', 'Gather a soft ball at the center of the body', 'Hands move toward the ball'),
  ('Punter', 2, 'Find the seam', 'Shape both hands around an imaginary ball and locate the seam', 'Rebuild the grip while keeping your eyes up', 'Hands stay level in front', 'Hold the ball with both hands and locate a seam', 'Rotate it into the same grip without dropping the eyes for long', 'Ball stays level in front'),
  ('Punter', 3, 'Carry shelf', 'Hold your empty hands over the kicking side at carry height', 'Take one walking step without changing the hand angle', 'Nose stays steady', 'Hold a soft ball over the kicking side with hands relaxed', 'Move one walking step without changing its angle', 'Nose stays steady'),
  ('Punter', 5, 'Walk to plant', 'Picture a short approach and a support foot spot', 'Walk from the catch position to the mark and pause', 'Support foot finishes beside the ball line', 'Mark a short approach and a support foot spot', 'Walk from the catch position to the mark and pause', 'Support foot finishes beside the ball line'),
  ('Punter', 6, 'Stationary drop', 'Hold both hands still at carry height and open them to mime the drop', 'Reset and show the release again without swinging your foot', 'No toss upward or kick', 'Release a soft ball onto a flat marked spot with both feet still', 'Repeat from the carry shelf and let the ball settle', 'No toss upward or kick'),
  ('Punter', 7, 'Drop alignment', 'Point to the spot directly below your kicking side hand', 'Lower your empty hand toward that spot without a swing', 'Hand stays over the same spot', 'Place a marker below the kicking side hand', 'Lower the ball slowly toward it without a swing', 'Ball stays over the marked track'),
  ('Punter', 10, 'Clear the space', 'Picture the protected approach lane and identify its edges', 'Walk to the end of the lane with hands on the ball', 'No side drift through the lane', 'Mark the protected approach lane and identify its edges', 'Walk to the end of the lane with hands on the ball', 'No side drift through the lane'),
  ('Punter', 11, 'Coverage transition', 'Relax your hands and identify a coverage landmark', 'Walk into the lane while looking for the return spot', 'Start only when the path is clear', 'Set the ball down and identify a coverage landmark', 'Walk into the lane while looking for the return marker', 'Start only when the path is clear'),
  ('Punter', 12, 'Operation sequence', 'Call catch, set and drop from a still start', 'Walk through the sequence empty handed without kicking', 'Drop happens after the base settles', 'Call catch, set and drop from a still start', 'Walk through the sequence with a soft ball and no kick', 'Drop happens after the base settles'),
  ('Quarterback', 1, 'Receive the snap', 'Start with hands presented and bring an imaginary snap to the chest', 'Reset your hands and look up to find a distant target', 'Eyes return up with two hands on ball', 'Start with hands presented and bring an imaginary snap to the chest', 'Pick up a soft ball from a waist high stand and find the far marker', 'Eyes return up with two hands on ball'),
  ('Quarterback', 2, 'Grip reset', 'Shape your fingers across imaginary laces without squeezing', 'Move from a two hand carry to the grip at a stop', 'Grip settles without looking down', 'Rest fingers across the laces without squeezing', 'Move from a two hand carry to the grip at a stop', 'Grip settles without looking down'),
  ('Quarterback', 6, 'Mesh point', 'Open toward a side spot and present the ball with both hands', 'Ride the ball past the spot and tuck it back', 'Ball stays in both hands through the fake', 'Open toward a side marker and present the ball with both hands', 'Ride the ball past the marker and tuck it back', 'Ball stays in both hands through the fake'),
  ('Quarterback', 8, 'Climb the pocket', 'Walk forward between two edge spots', 'Reset to face the original target after one step up', 'Feet never click together', 'Walk forward between two flat edge markers', 'Reset to face the original target after one step up', 'Feet never click together'),
  ('Running back', 1, 'Backfield alignment', 'Picture a center and stand two steps behind them', 'Offset one step and point to the intended gap', 'Hips face the line', 'Mark an imaginary center and stand two steps behind it', 'Offset one step and point to the intended gap', 'Hips face the line'),
  ('Running back', 2, 'Pocket for the handoff', 'Raise the near elbow and place the far palm near the waist', 'Close your arms around an imaginary handoff and cover it', 'Top arm matches the passer side', 'Raise the near elbow and place the far palm near the waist', 'Fit a soft ball into the pocket and cover it', 'Top arm matches the passer side'),
  ('Running back', 3, 'Track the mesh', 'Walk along a line with the pocket ready', 'Close both arms around the ball at the mesh spot', 'Feet continue on the same track', 'Walk along a line with the pocket ready', 'Close both arms around the ball at the mesh marker', 'Feet continue on the same track'),
  ('Running back', 4, 'Inside aiming point', 'Picture a guard and walk toward the inside edge', 'Stop before the line and point through the opening', 'Feet stay on the aiming line', 'Mark a guard and walk toward the inside edge', 'Stop before the line and point through the opening', 'Feet stay on the aiming line'),
  ('Running back', 5, 'Press the gap', 'Walk directly at an open lane between spots', 'Delay the turn until the final approach step', 'No early sideways drift', 'Walk directly at an open lane between markers', 'Delay the turn until the final approach step', 'No early sideways drift'),
  ('Running back', 10, 'Outlet route', 'Check inside then walk to a short target in the flat', 'Turn toward the passer with hands visible', 'Chest faces the passer at the outlet', 'Check inside then walk to a short flat marker', 'Turn toward the passer with hands visible', 'Chest faces the passer at the outlet'),
  ('Running back', 11, 'Boundary carry', 'Stop and secure the ball in the arm nearest the sideline', 'Walk the line with the free hand covering the ball', 'Ball stays away from the inside spot', 'Stop and secure the ball in the arm nearest the sideline', 'Walk the line with the free hand covering the ball', 'Ball stays away from the inside marker'),
  ('Safety', 1, 'Deep middle', 'Picture two wide receivers and stand centered behind them', 'Shift one step toward the wider side and reset', 'Keep both receivers in view', 'Place two wide markers and stand centered behind them', 'Shift one step toward the wider side and reset', 'Both markers stay in view'),
  ('Safety', 5, 'Overlap angle', 'Picture a deep outside route and start inside it', 'Walk toward a point beyond the route spot', 'Angle stays deeper than the route', 'Mark a deep outside route and start inside it', 'Walk toward a point beyond the route marker', 'Angle stays deeper than the route'),
  ('Safety', 6, 'Crossing exchange', 'Trace two crossing routes in the air with your fingers', 'Call the new threat entering your half', 'Eyes return to the new path', 'Label two crossing receiver paths with flat markers', 'Call the new threat entering your half', 'Eyes return to the new path'),
  ('Safety', 8, 'Alley support', 'Locate the space between inside pursuit and contain', 'Walk down the alley and stop before the runner mark', 'Finish inside the outside support spot', 'Locate the space between inside pursuit and contain', 'Walk down the alley and stop before the runner mark', 'Finish inside the outside support marker'),
  ('Safety', 9, 'Cutback responsibility', 'Picture a runner path going away from you', 'Shuffle down to the backside window and pause', 'No crossing past the cutback lane', 'Mark a runner path going away from you', 'Shuffle down to the backside window and pause', 'No crossing past the cutback lane'),
  ('Safety', 10, 'Communicate motion', 'Count receivers to each side before motion', 'Picture one receiver crossing the formation and call the new count', 'Both counts reflect the move', 'Count receivers to each side before motion', 'Move one marker across and call the new count', 'Both counts reflect the move'),
  ('Safety', 11, 'Intercept and secure', 'Picture a short pass arriving as you hold a balanced stance', 'Show the catch, cover and turn away from traffic', 'Two hands control the catch', 'Track a short self toss from a balanced stance', 'Gather, cover and turn away from the marked traffic', 'Two hands control the catch'),
  ('Skill movement', 4, 'Side travel', 'Step toward a side spot and bring the trail foot along', 'Return to center before changing sides', 'Feet stay apart', 'Step toward a side marker and bring the trail foot along', 'Return to center before changing sides', 'Feet stay apart'),
  ('Skill movement', 5, 'Turn to space', 'Open one foot toward a side gate and walk through', 'Face forward again at the far spot', 'Knees follow the toes', 'Open one foot toward a side gate and walk through', 'Face forward again at the far marker', 'Knees follow the toes'),
  ('Skill movement', 6, 'Receive high', 'Hold your hands in front of your chest with thumbs close', 'Reach for an imaginary high pass and tuck it in front', 'Eyes follow your hands into the tuck', 'Hold a soft ball at chest height and move both hands around it', 'Use a short self toss and gather it in front', 'Ball stays in view until secured'),
  ('Skill movement', 7, 'Receive low', 'Cup both hands at thigh height with little fingers close', 'Show how you gather a low pass to your ribs', 'Hands get under the ball', 'Lower the ball to thigh height and cup it with little fingers close', 'Gather a slowly rolling ball with both hands', 'Hands get under the ball'),
  ('Skill movement', 8, 'Cover the ball', 'Picture a ball tucked between fingertips, forearm, upper arm and ribs', 'Use the free hand to cover the nose while walking', 'No daylight at the elbow', 'Fit the ball between fingertips, forearm, upper arm and ribs', 'Use the free hand to cover the nose while walking', 'No daylight at the elbow'),
  ('Skill movement', 9, 'Switch in space', 'Mime moving a secured ball across your chest while standing still', 'Walk around a spot before stopping to switch', 'Both hands overlap during the switch', 'Hold the ball with both hands and transfer across the chest at a stop', 'Walk around a marker before stopping to switch', 'Both hands overlap during the switch'),
  ('Skill movement', 11, 'See the field', 'Walk a straight lane and name a color on the sideline', 'Look back to the front spot before stopping', 'Feet stay inside the lane', 'Walk a straight lane and name a color on the sideline', 'Look back to the front marker before stopping', 'Feet stay inside the lane'),
  ('Skill movement', 12, 'Combine the skills', 'Walk out, stop and show a two hand catch in the air', 'Secure the ball and exit through a side gate', 'Ball is covered before the exit', 'Walk out, stop and gather a soft self toss', 'Secure the ball and exit through a side gate', 'Ball is covered before the exit'),
  ('Tight end', 1, 'Attached alignment', 'Set a tackle spot and take a stance just outside it', 'Step off the line into a wing alignment', 'Name on or off the line before moving', 'Set a flat tackle mark and take a stance just outside it', 'Step off the line into a wing alignment', 'Name on or off the line before moving'),
  ('Tight end', 3, 'Base footwork', 'Step toward the near shoulder of an imaginary defender', 'Add the second step with hands inside the frame', 'Feet stay under the shoulders', 'Step toward the near edge of a flat marker', 'Add the second step with hands inside the frame', 'Feet stay under the shoulders'),
  ('Tight end', 4, 'Reach edge', 'Step diagonally toward the outside spot', 'Bring the trail foot along and finish square', 'Outside path stays covered', 'Step diagonally toward the outside marker', 'Bring the trail foot along and finish square', 'Outside path stays covered'),
  ('Tight end', 5, 'Release seam', 'Walk past the end of the line into a vertical lane', 'Show hands as soon as you clear the line', 'Stem stays straight upfield', 'Walk past an end marker into a vertical lane', 'Show hands after clearing the first marker', 'Stem stays straight upfield'),
  ('Tight end', 7, 'Chip and release', 'Pause at the edge of the line with palms ready', 'Withdraw hands and walk to a short outlet', 'No contact or lunge at the edge', 'Pause at a flat edge marker with palms ready', 'Withdraw hands and walk to a short outlet', 'No contact or lunge at the edge'),
  ('Tight end', 8, 'Hook window', 'Walk to the space between two linebacker marks', 'Turn toward the passer and settle with hands visible', 'Both spots stay outside the catch window', 'Walk to the space between two linebacker marks', 'Turn toward the passer and settle with hands visible', 'Both markers stay outside the catch window'),
  ('Tight end', 9, 'Stick route', 'Picture a short vertical stem and an outside exit', 'Stop at the stem mark then step toward the exit', 'Turn begins at the chosen depth', 'Mark a short vertical stem and an outside exit', 'Stop at the stem mark then step toward the exit', 'Turn begins at the chosen depth'),
  ('Tight end', 10, 'Low catch', 'Cup your empty hands in front of the thighs', 'Bring your hands to your ribs before turning upfield', 'Hands secure the ball before turning', 'Cup a soft ball in front of the thighs', 'Gather it to the ribs before turning upfield', 'Hands secure the ball before turning'),
  ('Wide receiver', 1, 'Release stance', 'Place the front foot just behind a line with hands relaxed', 'Say go and walk two steps', 'No backward rock before the start', 'Place the front foot just behind a line with hands relaxed', 'Leave on a hand signal and walk two steps', 'No backward rock before the start'),
  ('Wide receiver', 2, 'Straight stem', 'Walk upfield between two imaginary parallel lines', 'Look inside while staying on the stem', 'Shoulders stay pointed upfield', 'Walk upfield between two parallel markers', 'Look inside while staying on the stem', 'Shoulders stay pointed upfield'),
  ('Wide receiver', 3, 'Outside release', 'Step around the outside edge of a spot', 'Return to the original path beyond the spot', 'No extra loop into the sideline', 'Step around the outside edge of a flat marker', 'Return to the original path beyond the marker', 'No extra loop into the sideline'),
  ('Wide receiver', 4, 'Inside release', 'Step across the inside edge of a spot without contact', 'Get vertical by the second spot', 'First turn is tight to the spot', 'Step across the inside edge of a marker without contact', 'Get vertical by the second marker', 'First turn is tight to the marker'),
  ('Wide receiver', 5, 'Breakdown', 'Shorten the last two steps before a route spot', 'Settle facing the ball at the mark', 'Hips settle before the turn', 'Shorten the last two steps before a route marker', 'Settle facing the ball at the mark', 'Hips settle before the turn'),
  ('Wide receiver', 7, 'Out route', 'Walk to a depth spot and turn toward the sideline', 'Finish at the same depth while looking inside', 'No drift back upfield', 'Walk to a depth marker and turn toward the sideline', 'Finish at the same depth while looking inside', 'No drift back upfield'),
  ('Wide receiver', 8, 'Curl window', 'Walk to a spot, settle and face back toward the passer', 'Take one step back toward an imaginary throw', 'Chest shows to the passer', 'Walk to a marker, settle and face back toward the passer', 'Take one step back toward an imaginary throw', 'Chest shows to the passer'),
  ('Wide receiver', 9, 'Catch away', 'Lift both hands to meet an imaginary pass in front', 'Gather and tuck before taking a step', 'Ball stays off the chest until caught', 'Lift both hands to meet a soft self toss in front', 'Gather and tuck before taking a step', 'Ball stays off the chest until caught'),
  ('Wide receiver', 10, 'Sideline control', 'Walk beside a line and stop with both feet in bounds', 'Mime the catch then turn toward the field', 'Neither foot touches the line', 'Walk beside a line and stop with both feet in bounds', 'Gather a soft ball then turn toward the field', 'Neither foot touches the line'),
  ('Wide receiver', 11, 'Find grass', 'Picture two defenders and stop between them', 'Raise a hand then settle facing the passer', 'A clear throwing lane stays open', 'Set two markers as defenders and stop between them', 'Raise a hand then settle facing the passer', 'A clear throwing lane stays open'),
  ('Wide receiver', 12, 'Route finish', 'Name the depth and break direction before walking the route', 'Show the tuck at the finish and take two upfield steps', 'Ball is tucked before turning', 'Name the depth and break direction before walking the route', 'Secure a ball at the finish and take two upfield steps', 'Ball is tucked before turning')
  ) v(track,unit,title,old_setup,old_variation,old_check,new_setup,new_variation,new_check)
  where u.track=v.track and u.unit=v.unit and u.title=v.title
    and u.setup=v.old_setup and u.variation=v.old_variation and u.checkpoint=v.old_check
    and exists (select from paid_iq_staging.video_slots s where s.track=u.track and s.unit=u.unit);
  get diagnostics n=row_count;
  if n <> 95 then raise exception 'Unexpected practice data version'; end if;
  execute replace(pg_get_functiondef('public.fictional_practice_cards(uuid)'::regprocedure),
    $original$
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
 'Practice solo. Imagine the ball, players and field lines. Call your own cues. ' || case when w.n<=12 then case b.n when 1 then u.setup||'. Pause and check your position.'
 else u.setup||'. '||u.variation||'.' end
 else case b.n when 1 then 'Review the cue for '||prior.title||'. '||prior.setup||'. Reset completely. '||u.setup||'.'
 else 'Choose one or two and say it aloud before you start. On one, use the first action. On two, add the second. First action: '||u.setup||'. Second action: '||u.variation||'.' end end,
 u.checkpoint,log.signed_at,is_parent
 from generate_series(1,last_week) w(n) cross join generate_series(1,2) b(n)
 join paid_iq_staging.practice_units u on u.unit=1+(w.n-1)%12
 join paid_iq_staging.practice_units prior on prior.track=u.track and prior.unit=1+(u.unit+10)%12
 left join paid_iq_staging.practice_log log on log.athlete=target and log.track=u.track and log.wk=w.n and log.session_no=b.n
 where u.track=case when pos in ('Offensive line','Defensive line','Long snapper') then 'Line movement' else 'Skill movement' end
 or (package_name in ('Position Development','Elite') and u.track=pos and pos in
 ('Quarterback','Running back','Tight end','Offensive line','Wide receiver','Defensive line','Linebacker','Safety','Cornerback','Kicker','Punter','Long snapper'))
 order by w.n desc,b.n,u.track like '%movement' desc;
end $original$, $updated$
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
end $updated$);
  if (select prosrc from pg_proc where oid='public.fictional_practice_cards(uuid)'::regprocedure)
    is distinct from $updated$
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
end $updated$ then
    raise exception 'Practice function update failed';
  end if;
end
$solo$;
