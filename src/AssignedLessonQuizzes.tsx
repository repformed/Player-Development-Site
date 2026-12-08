import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Drill } from "./model";
import { AssetPreview } from "./components";
import { QuizPreview, type QuizQuestion } from "./QuizPreview";
import { LessonQuizGrades } from "./LessonQuizGrades";

export function AssignedLessonQuizzes({
  client,
  athlete,
  drills,
  progress,
}: {
  client: SupabaseClient;
  athlete: string;
  drills: Drill[];
  progress: boolean;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [attempt, setAttempt] = useState<{
    id: string;
    lesson: string;
    questions: QuizQuestion[];
  } | null>(null);
  useEffect(() => {
    let active = true;
    client
      .rpc("profile_lesson_quizzes", { athlete })
      .then(({ data, error }) => {
        if (active) {
          setIds(
            (data || []).map((row: { resource_id: string }) => row.resource_id),
          );
          if (error) setError("Quizzes could not be loaded.");
        }
      });
    return () => {
      active = false;
    };
  }, [client, athlete, drills]);
  async function start(lesson: string) {
    setBusy(true);
    setError("");
    try {
      const { data, error } = await client.rpc("start_lesson_quiz", {
        athlete,
        lesson,
      });
      if (error) throw error;
      setAttempt({ ...data, lesson });
    } catch {
      setError("This quiz could not be opened for this athlete.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!progress &&
        drills
          .filter((d) => ids.includes(d.id))
          .map((d) => (
            <details key={d.id}>
              <summary>{d.title} · Video and quiz</summary>
              <AssetPreview
                drill={d}
                onEnded={() => {
                  void client
                    .rpc("finish_lesson_video", { athlete, lesson: d.id })
                    .then(({ error }) => {
                      if (error)
                        setError("Video completion could not be saved.");
                    });
                }}
              />
              {attempt?.lesson === d.id && (
                <QuizPreview
                  key={attempt.id}
                  questions={attempt.questions}
                  submit={async (picks) => {
                    const { data, error } = await client.rpc(
                      "submit_lesson_quiz",
                      { attempt: attempt.id, picks },
                    );
                    if (error) throw error;
                    setRefresh((value) => value + 1);
                    return data as number;
                  }}
                />
              )}
              <button
                className="button"
                disabled={busy}
                onClick={() => void start(d.id)}
              >
                {attempt?.lesson === d.id
                  ? "Open current or next attempt"
                  : "Take quiz"}
              </button>
            </details>
          ))}
      <LessonQuizGrades client={client} athlete={athlete} refresh={refresh} />
    </>
  );
}
