import { useState } from "react";

export interface QuizQuestion {
  prompt: string;
  choices: string[];
  answer: number;
  feedback: string;
  diagram: string;
}
function shuffled(length: number) {
  const order = Array.from({length}, (_, i) => i);
  for (let i = length-1; i > 0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [order[i],order[j]] = [order[j],order[i]];
  }
  return order;
}
export function QuizPreview({questions}: {questions: QuizQuestion[]}) {
  const [orders] = useState(() => questions.map(q => shuffled(q.choices.length)));
  const [answers,setAnswers] = useState<Record<number,number>>({});
  const [page,setPage] = useState(0);
  const [done,setDone] = useState(false);
  if (done) return <section><h4>Practice result</h4><p>{questions.filter((q,i)=>answers[i]===q.answer).length} of {questions.length} correct</p>
    {questions.map((q,i)=><p key={i}><strong>{q.prompt}</strong><br/>{q.choices[q.answer]}. {q.feedback}</p>)}</section>;
  const q = questions[page];
  function choice(i: number, text: string) {
    return <button type="button" aria-pressed={answers[page]===i} className={answers[page]===i?"button":"button secondary"} onClick={()=>setAnswers({...answers,[page]:i})}>{text}</button>;
  }
  return <section aria-label="Athlete quiz preview"><p>Question {page+1} of {questions.length}</p><h4>{q.prompt}</h4>
    {q.diagram === "choices" ? <div className="actions">{orders[page].map(i=><span key={i}>{choice(i,q.choices[i])}</span>)}</div> :
    <div style={{background:"#154832",color:"white",padding:"1rem",border:"2px solid white",textAlign:"center"}}>
      {q.diagram === "end-zone" ? <><p>Field of play →</p><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",borderInline:"4px solid white",background:"#20382c"}}>{choice(0,"A")}<strong>END ZONE</strong>{choice(1,"B")}</div></> :
      <><p>{q.diagram==="right"?"Offense moves right →":"← Offense moves left"}</p><div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",alignItems:"center",borderBlock:"2px solid white"}}>{choice(0,"40")}<strong>50</strong>{choice(1,"40")}</div></>}
    </div>}
    <div className="actions"><button type="button" className="text-button" disabled={page===0} onClick={()=>setPage(page-1)}>Back</button><button type="button" className="button" disabled={answers[page]===undefined} onClick={()=>page+1===questions.length?setDone(true):setPage(page+1)}>{page+1===questions.length?"Submit preview":"Next"}</button></div></section>;
}
