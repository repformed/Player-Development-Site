import { QuizPreview } from "./QuizPreview";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

interface Question {
  prompt: string;
  choices: string[];
  answer: number;
  feedback: string;
  diagram: string;
}

export function LessonQuizEditor({
  client,
  resourceId,
}: {
  client: SupabaseClient;
  resourceId: string;
}) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [iq, setIQ] = useState(false);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    client
      .from("lesson_quiz_drafts")
      .select("questions,revision,football_iq")
      .eq("resource_id", resourceId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage("Quiz could not be loaded.");
        setLoaded(!error);
        if (data) {
          setIQ(data.football_iq);
          setQuestions(data.questions);
          setRevision(data.revision);
        }
      });
    return () => {
      active = false;
    };
  }, [client, resourceId]);
  function edit(index: number, patch: Partial<Question>) {
    setQuestions((items) =>
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
    setMessage("");
  }
  async function save() {
    setBusy(true);
    try {
      const write = client.from("lesson_quiz_drafts");
      const { data, error } = await (
        revision
          ? write
              .update({ questions, revision: revision + 1 })
              .eq("resource_id", resourceId)
              .eq("revision", revision)
          : write.insert({
              resource_id: resourceId,
              questions,
              football_iq: true,
            })
      )
        .select("revision")
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setMessage(
          "Another editor saved changes. Reopen the lesson before editing again.",
        );
        return;
      }
      setRevision(data.revision);
      setMessage("Quiz draft saved.");
    } catch {
      setMessage("Save failed. Your edits are still here.");
    } finally {
      setBusy(false);
    }
  }
  const blank = (): Question => ({
    prompt: "",
    choices: ["", "", ""],
    answer: 0,
    feedback: "",
    diagram: "choices",
  });
  if (!revision && !questions.length)
    return loaded ? (
      <button
        className="text-button"
        onClick={() => {
          setIQ(true);
          setQuestions([blank()]);
        }}
      >
        Create Football IQ quiz
      </button>
    ) : message ? (
      <p role="alert">{message}</p>
    ) : null;
  return (
    <details>
      <summary>Lesson quiz ({questions.length} questions)</summary>
      {iq && <p>Save and approve the quiz, then publish the lesson. Athletes in all four packages will see it automatically for their age group.</p>}
      <button
        type="button"
        className="text-button"
        onClick={() => setPreview(!preview)}
      >
        {preview ? "Close preview" : "Preview as athlete"}
      </button>
      <button
        className="button secondary"
        type="button"
        disabled={busy || !revision}
        onClick={async () => {
          setBusy(true);
          try {
            const { error } = await client.rpc("release_lesson_quiz", {
              lesson: resourceId,
              expected_revision: revision,
            });
            setMessage(
              error
                ? "Approval failed. Save and reopen the latest draft."
                : iq
                  ? "Quiz approved. The published lesson is included in every active package for its age groups."
                  : "Quiz approved for assigned athletes.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        Approve saved quiz
      </button>
      {preview ? (
        <QuizPreview questions={questions} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            {questions.map((q, i) => (
              <fieldset key={i}>
                <legend>Question {i + 1}</legend>
                <label>
                  Question
                  <input
                    required
                    value={q.prompt}
                    onChange={(e) => edit(i, { prompt: e.target.value })}
                  />
                </label>
                {q.diagram !== "choices" && (
                  <p>
                    {q.diagram === "end-zone"
                      ? "Diagram A marks the goal line and B marks the end line."
                      : "Field direction: attacking " + q.diagram + "."}
                  </p>
                )}
                {q.choices.map((choice, j) => (
                  <label key={j}>
                    Choice {j + 1}
                    <input
                      required
                      value={choice}
                      onChange={(e) =>
                        edit(i, {
                          choices: q.choices.map((v, k) =>
                            k === j ? e.target.value : v,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <label>
                  Correct answer
                  <select
                    value={q.answer}
                    onChange={(e) =>
                      edit(i, { answer: Number(e.target.value) })
                    }
                  >
                    {q.choices.map((v, j) => (
                      <option key={j} value={j}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  After-answer explanation
                  <textarea
                    required
                    value={q.feedback}
                    onChange={(e) => edit(i, { feedback: e.target.value })}
                  />
                </label>
              </fieldset>
            ))}
            <button
              type="button"
              onClick={() => setQuestions([...questions, blank()])}
            >
              Add question
            </button>
          </fieldset>
          <button className="button" disabled={busy}>
            {busy ? "Saving…" : "Save quiz draft"}
          </button>

        </form>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
