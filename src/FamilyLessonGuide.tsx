import { useState } from "react";
import { lessonCue, walkthroughs } from "./sharedCurriculum";
import { TRAINING_POSITIONS } from "./model";

type Props = {
  storageKey: string;
  ordinal: number;
  plan: string;
  position: string;
};

export function FamilyLessonGuide({storageKey, ordinal, plan, position}: Props) {
  const [state, setState] = useState(() => {
    try {
      return { reviewed: sessionStorage.getItem(storageKey) === "yes", temporary:false };
    } catch {
      return { reviewed:false, temporary:true };
    }
  });
  function toggle() {
    const reviewed = !state.reviewed;
    try {
      if (reviewed) sessionStorage.setItem(storageKey,"yes");
      else sessionStorage.removeItem(storageKey);
      setState({reviewed,temporary:false});
    } catch {
      setState({reviewed,temporary:true});
    }
  }
  const cue = lessonCue("",ordinal);
  if (!cue) return null;
  const positionPlan = ["Position Development","Elite","Elite Coaching"].includes(plan);
  const track = TRAINING_POSITIONS.find(p=>p===position);
  const movement = ["Offensive line","Defensive line","Long snapper"].includes(position)
    ? "Line movement" : "Skill movement";
  const extra = positionPlan && track ? walkthroughs[track]
    : plan === "Fundamentals" && track ? walkthroughs[movement] : null;
  return (
    <section aria-label="Family lesson guide" style={{minWidth:0,overflowWrap:"anywhere"}}>
      <h4>Watch together</h4>
      <p>{cue}</p>
      <p>Pause the video. Ask your athlete to point out the clue and explain what happens next. Replay the moment to check.</p>
      {extra && <p><strong>Try it solo. </strong>{extra}</p>}
      <p>Only the athlete’s own quiz counts toward passing this week. This family review stays in this tab.</p>
      <button type="button" className="button secondary" aria-pressed={state.reviewed}
        style={{maxWidth:"100%",minHeight:48,whiteSpace:"normal"}} onClick={toggle}>
        {state.reviewed ? "Reviewed together · Undo" : "Mark reviewed together"}
      </button>
      {state.temporary && <p role="status">Storage is unavailable. This review may clear when you close the lesson.</p>}
    </section>
  );
}
