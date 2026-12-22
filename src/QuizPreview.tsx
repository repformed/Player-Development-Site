import { useState } from "react";

export interface QuizQuestion {
  prompt: string;
  choices: string[];
  answer?: number;
  feedback?: string;
  diagram: string;
}
function shuffled(length: number) {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
export function QuizPreview({
  questions,
  submit,
}: {
  questions: QuizQuestion[];
  submit?: (answers: number[]) => Promise<number>;
}) {
  const [orders] = useState(() =>
    questions.map((q) => shuffled(q.choices.length)),
  );
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [page, setPage] = useState(0);
  const [done, setDone] = useState(false);
  const [score, setScore] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function finish() {
    setBusy(true);
    setError("");
    try {
      const picks = questions.map((_, i) => answers[i]);
      setScore(
        submit
          ? await submit(picks)
          : questions.filter((q, i) => picks[i] === q.answer).length,
      );
      setDone(true);
    } catch {
      setError("Could not save or confirm this attempt. Select Submit quiz again to retry the same answers.");
    } finally {
      setBusy(false);
    }
  }
  if (done)
    return (
      <section>
        <h4>{submit ? "Quiz result" : "Practice result"}</h4>
        <p role="status" aria-atomic="true">
          {score} of {questions.length} correct
        </p>
        {!submit &&
          questions.map((q, i) => (
            <p key={i}>
              <strong>{q.prompt}</strong>
              <br />
              {q.choices[q.answer!]}. {q.feedback}
            </p>
          ))}
      </section>
    );
  // Once submitted, a missing response can mean the server already scored
  // this attempt. Reusing the attempt with different picks would be misleading.
  const locked = busy || (!!submit && !!error);
  const q = questions[page];
  function choice(i: number, text: string, label?: string) {
    return (
      <button
        type="button"
        disabled={locked}
        aria-label={label}
        aria-pressed={answers[page] === i}
        className={answers[page] === i ? "button" : "button secondary"}
        onClick={() => setAnswers({ ...answers, [page]: i })}
      >
        {text}
      </button>
    );
  }
  return (
    <section aria-label="Athlete quiz preview">
      <div aria-live="polite" aria-atomic="true">
        <p>Question {page + 1} of {questions.length}</p>
        <h4>{q.prompt}</h4>
      </div>
      {q.diagram === "choices" ? (
        <div className="actions">
          {orders[page].map((i) => (
            <span key={i}>{choice(i, q.choices[i])}</span>
          ))}
        </div>
      ) : (
        <div
          style={{
            background: "#154832",
            color: "white",
            padding: "1rem",
            border: "2px solid white",
            textAlign: "center",
          }}
        >
          {q.diagram === "end-zone" ? (
            <>
              <p>Field of play →</p>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  borderInline: "4px solid white",
                  background: "#20382c",
                }}
              >
                {choice(0, "A")}
                <strong>END ZONE</strong>
                {choice(1, "B")}
              </div>
            </>
          ) : (
            <>
              <p>
                {q.diagram === "right"
                  ? "Offense moves right →"
                  : "← Offense moves left"}
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3,1fr)",
                  alignItems: "center",
                  borderBlock: "2px solid white",
                }}
              >
                {choice(0, "40", "40-yard line on the left")}
                <strong>50</strong>
                {choice(1, "40", "40-yard line on the right")}
              </div>
            </>
          )}
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          className="text-button"
          disabled={locked || page === 0}
          onClick={() => setPage(page - 1)}
        >
          Back
        </button>
        <button
          type="button"
          className="button"
          disabled={busy || answers[page] === undefined}
          onClick={() =>
            page + 1 === questions.length ? void finish() : setPage(page + 1)
          }
        >
          {page + 1 === questions.length
            ? submit
              ? "Submit quiz"
              : "Submit preview"
            : "Next"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
