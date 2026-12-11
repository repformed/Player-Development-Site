import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./lessonLayout.css";
import { SharedContent } from "./sharedContent";
import type { Drill } from "./model";
import { AssetPreview } from "./components";
import { QuizPreview, type QuizQuestion } from "./QuizPreview";
import { LessonQuizGrades } from "./LessonQuizGrades";

import type { PrivatePlayer } from "./accounts";
import { WeekOnePractice } from "./WeekOnePractice";
import { AthleteVideoReview } from "./VideoReview";

export function AssignedLessonQuizzes({
  client,
  athlete,
  player,
  drills,
  progress,
}: {
  client: SupabaseClient;
  athlete: string;
  player: PrivatePlayer;
  drills: Drill[];
  progress: boolean;
}) {
  const [recording, setRecording] = useState(false);
  useEffect(() => {
    let active = true;
    setRecording(false);
    void client
      .rpc("athlete_has_recording", { athlete })
      .then(({ data, error }) => {
        if (active) setRecording(!error && data === true);
      });
    return () => {
      active = false;
    };
  }, [client, athlete]);
  const [lessons, setLessons] = useState<Drill[]>([]);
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
    Promise.all([
      new SharedContent(client).packageIQ(athlete),
      client.rpc("profile_lesson_quizzes", { athlete }),
    ])
      .then(([included, assigned]) => {
        if (!active) return;
        if (assigned.error) throw assigned.error;
        const ids = new Set(
          (assigned.data || []).map(
            (row: { resource_id: string }) => row.resource_id,
          ),
        );
        const combined = new Map(included.map((d) => [d.id, d]));
        for (const d of drills) if (ids.has(d.id)) combined.set(d.id, d);
        setLessons([...combined.values()].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })));
      })
      .catch(() => {
        if (active) setError("Quizzes could not be loaded.");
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
      {!progress && lessons.length > 0 && (
        <section className="iq-lessons" aria-label="Lessons">
          <h2>Football IQ</h2>
          {lessons.map((d) => (
            <details key={d.id} open={lessons.length === 1}>
              <summary>
                {d.title.replace(/^Repformed Football IQ\s*\|\s*/i, "")}
              </summary>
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
              {recording && (
                <details>
                  <summary>Upload recording</summary>
                  <WeekOnePractice client={client} athlete={athlete} recordingOnly />
                  <AthleteVideoReview
                    client={client}
                    player={player}
                    drills={[d]}
                  />
                </details>
              )}
            </details>
          ))}
        </section>
      )}
      <WeekOnePractice client={client} athlete={athlete} />
      {(progress || refresh > 0) && (
        <LessonQuizGrades client={client} athlete={athlete} refresh={refresh} />
      )}
    </>
  );
}
