import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
type Recording = {athlete:string;nickname:string;clip:string;feedback:string|null};

export function SampleRecordingReviews({client}:{client:SupabaseClient}) {
  const [rows,setRows]=useState<Recording[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    void client.rpc("owner_sample_recordings").then(({data,error})=>{
      if(!active)return;
      if(error)setError("Practice recordings could not be loaded.");
      else setRows(data || []);
    });
    return ()=>{active=false};
  },[client]);
  return <>{error && <p role="alert">{error}</p>}{rows.map(row=><RecordingReview key={row.athlete} row={row} client={client}/>)}</>;
}
function RecordingReview({row,client}:{row:Recording;client:SupabaseClient}){
  const [feedback,setFeedback]=useState(row.feedback || "");
  const [message,setMessage]=useState(row.feedback ? "Review saved" : "");
  const [busy,setBusy]=useState(false);
  async function save(){
    setBusy(true);
    try {
      const {error}=await client.rpc("review_sample_recording",{athlete:row.athlete,feedback});
      setMessage(error ? "Could not save review. Try again." : "Review saved");
    }finally{setBusy(false)}
  }
  return <section className="panel"><h2>{row.nickname} · Receiver out route</h2>
    <video controls preload="metadata" aria-label="Receiver out route recording" style={{width:"100%",maxWidth:640}} src={"data:video/mp4;base64,"+row.clip.replace(/\s/g,"")}/>
    <label>Coaching feedback<textarea maxLength={1000} value={feedback} onChange={e=>{setFeedback(e.target.value);setMessage("")}}/></label>
    <button className="button" disabled={busy || !feedback.trim()} onClick={()=>void save()}>Save review</button>
    <p role="status">{message}</p></section>;
}
