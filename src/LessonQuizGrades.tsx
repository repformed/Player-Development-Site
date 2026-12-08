import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
type Grade = {
  nickname: string;
  title: string;
  profile_id: string;
  submitted_at: string;
  correct: number;
  total: number;
  review: { prompt: string; correct: boolean; feedback: string }[];
};
export function LessonQuizGrades({
  client,
  athlete,
  lesson,
  refresh = 0,
}: {
  client: SupabaseClient;
  athlete?: string;
  lesson?: string;
  refresh?: number;
}) {
  const [rows, setRows] = useState<Grade[]>([]);
  const [roster, setRoster] = useState<
    { profile_id: string; nickname: string; watched: boolean }[]
  >([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (lesson)
      client.rpc("lesson_quiz_roster", { lesson }).then(({ data, error }) => {
        if (active) {
          setRoster(data || []);
          if (error) setError("Roster could not be loaded.");
        }
      });
    client
      .rpc("lesson_quiz_grades", {
        athlete: athlete || null,
        lesson: lesson || null,
      })
      .then(({ data, error }) => {
        if (active) {
          setRows(data || []);
          setError(error ? "Results could not be loaded." : "");
        }
      });
    return () => {
      active = false;
    };
  }, [client, athlete, lesson, refresh]);
  const firstScores = roster.flatMap((p) => {
    const first = rows
      .filter((r) => r.profile_id === p.profile_id)
      .slice(-1)[0];
    return first ? [first.correct / first.total] : [];
  });
  const missed = new Map<string, number>();
  for (const row of rows)
    for (const q of row.review)
      if (!q.correct) missed.set(q.prompt, (missed.get(q.prompt) || 0) + 1);
  return (
    <details>
      <summary>Quiz results ({rows.length} submitted)</summary>
      {error && <p role="alert">{error}</p>}
      {lesson && (
        <>
          <p>
            {roster.length} assigned · {roster.filter((p) => p.watched).length}{" "}
            watched · {firstScores.length} submitted · Average first score{" "}
            {firstScores.length
              ? Math.round(
                  (100 * firstScores.reduce((a, b) => a + b, 0)) /
                    firstScores.length,
                ) + "%"
              : "—"}
          </p>
          <ul>
            {roster.map((p) => {
              const attempts = rows.filter(
                (r) => r.profile_id === p.profile_id,
              );
              const first = attempts.slice(-1)[0];
              const latest = attempts[0];
              return (
                <li key={p.profile_id}>
                  {p.nickname} ·{" "}
                  {first && latest
                    ? "First " +
                      first.correct +
                      "/" +
                      first.total +
                      " · Latest " +
                      latest.correct +
                      "/" +
                      latest.total +
                      " · " +
                      attempts.length +
                      " attempts"
                    : "Awaiting submission"}
                </li>
              );
            })}
          </ul>
          {missed.size > 0 && (
            <details>
              <summary>Most missed questions</summary>
              <ol>
                {Array.from(missed)
                  .sort((a, b) => b[1] - a[1])
                  .map(([prompt, n]) => (
                    <li key={prompt}>
                      {prompt} · {n} missed
                    </li>
                  ))}
              </ol>
            </details>
          )}
        </>
      )}
      {rows.length === 0 && !error && <p>No submitted attempts yet.</p>}
      {rows.map((r, i) => (
        <details key={r.profile_id + r.submitted_at + i}>
          <summary>
            {r.nickname} · {r.title} · {r.correct}/{r.total} ·{" "}
            {new Date(r.submitted_at).toLocaleString()}
          </summary>
          <ol>
            {r.review.map((q, j) => (
              <li key={j}>
                {q.prompt} <strong>{q.correct ? "Correct" : "Missed"}</strong> ·{" "}
                {q.feedback}
              </li>
            ))}
          </ol>
        </details>
      ))}
    </details>
  );
}
