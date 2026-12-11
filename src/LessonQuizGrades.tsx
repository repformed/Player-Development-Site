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
  const best = new Map<string, Grade>();
  for (const row of rows) {
    const key = JSON.stringify([row.profile_id, row.title]);
    const previous = best.get(key);
    if (
      !previous ||
      row.correct / row.total > previous.correct / previous.total
    )
      best.set(key, row);
  }
  const grades = [...best.values()].sort(
    (a, b) =>
      a.nickname.localeCompare(b.nickname) || a.title.localeCompare(b.title),
  );
  const missed = new Map<string, number>();
  for (const row of rows)
    for (const q of row.review)
      if (!q.correct) missed.set(q.prompt, (missed.get(q.prompt) || 0) + 1);
  return (
    <details>
      <summary>
        {lesson ? "Quiz results" : "Quiz grades"} ({grades.length})
      </summary>
      {error && <p role="alert">{error}</p>}
      {lesson && (
        <>
          <p>{grades.length} athletes submitted</p>
          {roster
            .filter((p) => !grades.some((r) => r.profile_id === p.profile_id))
            .map((p) => (
              <p key={p.profile_id}>{p.nickname} · Awaiting submission</p>
            ))}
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
      <ul>
        {grades.map((r) => (
          <li key={JSON.stringify([r.profile_id, r.title])}>
            <strong>{r.nickname}</strong> ·{" "}
            {r.title.replace(/^Repformed Football IQ\s*\|\s*/i, "")} · Best{" "}
            {Math.round((100 * r.correct) / r.total)}% ({r.correct}/{r.total})
          </li>
        ))}
      </ul>
    </details>
  );
}
