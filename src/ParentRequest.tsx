import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withProgressDeadline } from "./progressDeadline";

const notice = "family-training-preview-1";
type Status = {state:"none"} | {
  state:"notice" | "pending"; request:string; notice:string;
  login:boolean; updates:boolean; expires:string;
};

export function ParentRequest({client}:{client:SupabaseClient}) {
  const [row,setRow]=useState<Status | null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [choices,setChoices]=useState([false,false,false,false]);
  const active=useRef<AbortController | null>(null);
  useEffect(()=>()=>{active.current?.abort();active.current=null},[]);
  const request=row && row.state!=="none" ? row.request : null;
  async function send(action:"read"|"begin"|"accept"|"withdraw") {
    if (active.current) return;
    const controller=new AbortController();
    active.current=controller;
    setBusy(true);
    setFailed(false);
    try {
      const {data,error}=await withProgressDeadline(controller,client.rpc("fictional_parent_request",{
        action_name:action,expected_request:request,notice_seen:notice,
        guardian_confirmed:choices[0],training_approved:choices[1],
        login_choice:choices[2],update_choice:choices[3],
      }).abortSignal(controller.signal));
      if(active.current!==controller)return;
      if(error || !data || (data.state!=="none" && (
        !["notice","pending"].includes(data.state) || data.notice!==notice || !data.request ||
        typeof data.login!=="boolean" || typeof data.updates!=="boolean" ||
        !Number.isFinite(Date.parse(data.expires))))) throw Error();
      setRow(data);
      setChoices([false,false,false,false]);
    } catch {
      if(active.current===controller){setRow(null);setFailed(true)}
    } finally {
      if(active.current===controller){active.current=null;setBusy(false)}
    }
  }
  return <details style={{marginBlock:"1rem"}} onToggle={e=>{
    if(e.currentTarget.open)void send("read");
  }}>
    <summary style={{cursor:"pointer",paddingBlock:12}}>Youth training permissions · Test only</summary>
    <p>Try this with a fictional family. No child profile, payment, email or video upload will be created.</p>
    <div role="status" aria-live="polite">
      {busy?"Checking your request…":failed?"We couldn’t confirm your choices. Check the saved status before trying again.":null}
    </div>
    {failed && <button type="button" className="button secondary" onClick={()=>void send("read")}>Check saved status</button>}
    {row?.state==="none" && <button className="button" type="button" disabled={busy} onClick={()=>void send("begin")}>Review permissions</button>}
    {row?.state==="notice" && <fieldset style={{minWidth:0}} disabled={busy}>
      <legend>Choose what to allow</legend>
      <p>Repformed would use an athlete nickname, age group, position, quiz scores and completed drills to assign training and show progress to your family. Sign-in and parent messages are optional. Video sharing is separate and stays off.</p>
      {["I’m 18 or older and the parent or legal guardian.",
        "I agree to the training and progress tracking described above.",
        "Allow the athlete to sign in independently (optional).",
        "Send me progress updates (optional)."].map((label,i)=>
        <label key={label} style={{display:"flex",alignItems:"center",gap:12,minHeight:48,paddingBlock:6}}>
          <input type="checkbox" style={{width:20,height:20,flexShrink:0}} checked={choices[i]}
            onChange={event=>setChoices(choices.map((v,j)=>i===j?event.target.checked:v))}/>
          <span>{label}</span>
        </label>)}
      <p>Only the test parent account, notice version, choices and timing are recorded. The request expires in 24 hours. You can withdraw it here.</p>
      <button type="button" className="button" disabled={!choices[0]||!choices[1]} onClick={()=>void send("accept")}>Save test choices</button>
    </fieldset>}
    {row?.state==="pending" && <div role="status">
      <strong>Choices saved. Parent verification is still pending.</strong>
      <p>Training requested · Athlete sign-in {row.login?"requested":"off"} · Parent updates {row.updates?"requested":"off"}</p>
      <p>Access stays closed. This request expires {new Date(row.expires).toLocaleString()}.</p>
    </div>}
    {request && <button type="button" className="button secondary" disabled={busy} onClick={()=>void send("withdraw")}>
      {row?.state==="pending"?"Withdraw request":"Cancel request"}
    </button>}
  </details>;
}
