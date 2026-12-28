import { useState } from "react";
import { TRAINING_POSITIONS } from "./model";

const prompts: Record<(typeof TRAINING_POSITIONS)[number], string> = {
  Quarterback: "Show your hands for the snap and bring the imaginary ball to your chest.",
  "Running back": "Picture the center. Walk two steps toward an open gap and stop.",
  "Tight end": "Picture the tackle and line up just outside that spot.",
  "Offensive line": "Point between the center and guard. Name the A gap.",
  "Wide receiver": "Picture the line of scrimmage. Start behind it and walk two steps forward.",
  "Defensive line": "Picture a guard. Point to the inside shoulder, then the outside shoulder.",
  Linebacker: "Picture two guards. Stand behind a gap and name the guard closest to you.",
  Safety: "Picture two receivers and find the midpoint between them.",
  Cornerback: "Point to the sideline, then show how much space a receiver has outside.",
  Kicker: "Point toward a target. Walk two steps along that line without kicking.",
  Punter: "Show a target with your hands. Bring the imaginary snap to the middle.",
  "Long snapper": "Point to the imaginary ball, then trace a straight path toward the target.",
};
const questions = [
  ["The line of scrimmage runs through the ball. Which way does it go?", "Sideline to sideline", "Goal line to goal line", 0, "It runs across the width of the field."],
  ["On first and ten you gain four yards. What comes next?", "Second and four", "Second and six", 1, "Ten minus four leaves six yards."],
] as const;

function Week({ storageKey }: { storageKey: string }) {
  const [saved,setSaved] = useState(() => {
    try { return Number(sessionStorage.getItem(storageKey)) & 63; }
    catch { return 0; }
  });
  const [temporary,setTemporary] = useState(false);
  const [retry,setRetry] = useState(-1);
  const [position,setPosition] = useState<(typeof TRAINING_POSITIONS)[number]>(() => {
    try { return TRAINING_POSITIONS.find(p=>p===sessionStorage.getItem(storageKey+".position")) ?? TRAINING_POSITIONS[0]; }
    catch { return TRAINING_POSITIONS[0]; }
  });
  function update(n:number, p=position) {
    setSaved(n);
    setPosition(p);
    try {
      sessionStorage.removeItem(storageKey);
      sessionStorage.setItem(storageKey+".position",p);
      sessionStorage.setItem(storageKey,String(n));
    } catch { setTemporary(true); }
  }
  const practice = [
    ["Movement A", "Find open space. Stand with feet comfortably apart, knees soft and eyes up."],
    ["Movement B", "Walk two short steps. Pause in balance, then reset."],
    [position+" A", prompts[position]],
    [position+" B", "Say the cue aloud. Repeat the first position drill slowly and pause at the finish."],
  ];
  const done = (i:number)=>Boolean(saved & (1<<i));
  return <div style={{minWidth:0,overflowWrap:"anywhere"}}>
    <label>Practice position
      <select style={{width:"100%",minHeight:48}} value={position} onChange={e=>{
        const next=TRAINING_POSITIONS.find(p=>p===e.target.value);
        if(next) update(saved & 15,next);
      }}>{TRAINING_POSITIONS.map(p=><option key={p}>{p}</option>)}</select>
    </label>
    <p>Changing position clears the two position confirmations.</p>
    <p role="status">{[0,1].filter(done).length}/2 lessons · {[2,3,4,5].filter(done).length}/4 practices{saved===63?" · Week complete":""}</p>
    {temporary && <p role="alert">Storage unavailable. Switching athletes or reloading may clear this preview.</p>}
    <h3>Football IQ</h3>
    <p>Read each question aloud and select your athlete’s answer.</p>
    {questions.map(([prompt,a,b,answer,why],i)=><div key={prompt}>
      <p><strong>{prompt}</strong></p>
      {!done(i) && <div style={{display:"flex",flexWrap:"wrap",gap:8}}>{[a,b].map((option,j)=>
        <button type="button" className="button secondary" key={option} style={{minHeight:48,maxWidth:"100%",whiteSpace:"normal"}}
          onClick={()=>{if(j===answer){update(saved|(1<<i));setRetry(-1);}else setRetry(i);}}>{option}</button>)}</div>}
      <p role="status">{done(i)?"Passed. "+why:retry===i?"Try again. "+why:""}</p>
    </div>)}
    <h3>Solo practice</h3>
    <p>No equipment needed. Picture the ball and other players. Confirm only the steps you watched.</p>
    {practice.map(([title,steps],i)=><div key={title}>
      <h4>{title}</h4><p>{steps}</p>
      <button type="button" className="button secondary" style={{minHeight:48}} aria-pressed={done(i+2)}
        aria-label={(done(i+2)?"Undo confirmation for ":"Confirm practice for ")+title}
        onClick={()=>update(saved^(1<<(i+2)))}>{done(i+2)?"Confirmed · Undo":"Confirm practice"}</button>
    </div>)}
  </div>;
}

export function FamilySample({parent}:{parent:string}) {
  const [sample,setSample]=useState("Jordan");
  return <details className="panel" style={{minWidth:0,marginBlock:16}}>
    <summary style={{cursor:"pointer",minHeight:48,paddingBlock:12}}>Try a parent-led training week</summary>
    <h2>Week 1 · Family preview</h2>
    <p>Fictional athletes only. Practice together without a child login. Progress stays in this tab and never changes grades or billing.</p>
    <label>Sample athlete
      <select style={{width:"100%",minHeight:48}} value={sample} onChange={e=>setSample(e.target.value)}>
        <option>Jordan</option><option>Casey</option>
      </select>
    </label>
    <Week key={sample} storageKey={"repformed.sample.v1."+parent+"."+sample}/>
  </details>;
}
