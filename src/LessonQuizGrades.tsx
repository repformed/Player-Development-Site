import { gradePercent, lessonLabel, lessonSlot } from "./lessonIdentity";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
type Grade = {
  resource_id?: string;
  ordinal?: number;
  nickname: string;
  title: string;
  profile_id: string;
  submitted_at: string;
  correct: number;
  total: number;
  review: { prompt: string; correct: boolean; feedback: string }[];
};
function gradeKey(row: Grade) {
  // Older grade responses did not identify the resource. Preserve their
  // existing best-attempt behavior without blending them with new responses.
  return JSON.stringify([row.profile_id, row.resource_id ?? null,
    row.resource_id ? null : row.title]);
}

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
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState({ client, athlete, lesson, refresh, version: 0 });
  if (scope.client !== client || scope.athlete !== athlete || scope.lesson !== lesson || scope.refresh !== refresh) {
    setScope({ client, athlete, lesson, refresh, version: scope.version + 1 });
  }
  return (
    <details open={!athlete && !lesson}>
      <ScopedQuizGrades
        key={scope.version}
        client={client}
        athlete={athlete}
        lesson={lesson}
        query={query}
        setQuery={setQuery}
      />
    </details>
  );
}

function ScopedQuizGrades({ client, athlete, lesson, query, setQuery }: {
  client: SupabaseClient;
  athlete?: string;
  lesson?: string;
  query: string;
  setQuery: (query: string) => void;
}) {
  const [rows, setRows] = useState<Grade[]>([]);
  const [roster, setRoster] = useState<
    { profile_id: string; nickname: string; watched: boolean }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    // A late grades response must never clear an earlier roster failure.
    void Promise.all([
      client.rpc("lesson_quiz_grades", {
        athlete: athlete || null,
        lesson: lesson || null,
      }),
      lesson ? client.rpc("lesson_quiz_roster", { lesson }) : null,
    ]).then(([results, members]) => {
      if (!active) return;
      if (results.error || members?.error) {
        setError(results.error ? "Results could not be loaded." : "Roster could not be loaded.");
      } else {
        setRows(results.data || []);
        setRoster(members?.data || []);
      }
      setLoading(false);
    }).catch(() => {
      if (active) {
        setError("Results could not be loaded.");
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [client, athlete, lesson, retry]);
  const best = new Map<string, Grade>();
  for (const row of rows) {
    const key = gradeKey(row);
    const previous = best.get(key);
    if (
      !previous ||
      row.correct / row.total > previous.correct / previous.total
    )
      best.set(key, row);
  }
  const grades = [...best.values()].sort(
    (a, b) =>
      a.nickname.localeCompare(b.nickname) || a.profile_id.localeCompare(b.profile_id) ||
      (lessonSlot(a.ordinal) ?? Infinity) - (lessonSlot(b.ordinal) ?? Infinity) ||
      a.title.localeCompare(b.title, undefined, { numeric: true }),
  );
  const visible = grades.filter((row) =>
    (row.nickname + " " + lessonLabel(row.title, row.ordinal))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const missed = new Map<string, number>();
  for (const row of rows)
    for (const q of row.review)
      if (!q.correct) missed.set(q.prompt, (missed.get(q.prompt) || 0) + 1);
  return (
    <>
      <summary>
        {lesson ? "Quiz results" : "Quiz grades"}{loading ? " (loading…)" : error ? "" : " (" + grades.length + ")"}
      </summary>
      {error && (
        <div>
          <p role="alert">{error}</p>
          <button className="button secondary" onClick={() => {
            setError("");
            setLoading(true);
            setRetry(n => n + 1);
          }}>Retry grades</button>
        </div>
      )}
      {lesson && !loading && !error && (
        <>
          <p>
            {grades.length} {grades.length === 1 ? "athlete" : "athletes"}{" "}
            submitted
          </p>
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
      {!loading && rows.length === 0 && !error && <p>No submitted attempts yet.</p>}
      {!lesson && !athlete && grades.length > 0 && (
        <label>
          Find athlete or lesson
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      {query && !visible.length && <p>No matching grades.</p>}
      <ul className="quiz-grade-list">
        {visible.map((r) => (
          <li key={gradeKey(r)}>
            <strong>{r.nickname}</strong>{" "}
            <span>{lessonLabel(r.title, r.ordinal)}</span>{" "}<b>
            {gradePercent((100 * r.correct) / r.total)}%</b> <small>{r.correct * 5 >= r.total * 4 ? "Passed" : "Retry needed"}</small>
          </li>
        ))}
      </ul>
    </>
  );
}
