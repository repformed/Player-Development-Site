import { withProgressDeadline } from "./progressDeadline";
import { athleteNames } from "./athleteNames";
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
  return JSON.stringify([
    row.profile_id,
    row.resource_id ?? null,
    row.resource_id ? null : row.title,
  ]);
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
  const [scope, setScope] = useState({
    client,
    athlete,
    lesson,
    refresh,
    version: 0,
  });
  if (
    scope.client !== client ||
    scope.athlete !== athlete ||
    scope.lesson !== lesson ||
    scope.refresh !== refresh
  ) {
    setScope({ client, athlete, lesson, refresh, version: scope.version + 1 });
  }
  const report = (
    <ScopedQuizGrades
      key={scope.version}
      client={client}
      athlete={athlete}
      lesson={lesson}
      query={query}
      setQuery={setQuery}
    />
  );
  return athlete || lesson ? (
    <details>{report}</details>
  ) : (
    <div className="owner-grades">{report}</div>
  );
}

const pageSize = 8;

function AthleteGrades({ grades }: { grades: Grade[] }) {
  const [all, setAll] = useState(false);
  const { nickname } = grades[0];
  const shown = all ? grades : grades.slice(-2);
  return (
    <li className="owner-grade-row">
      <h3>{nickname}</h3>
      <ul
        role="list"
        className="owner-grade-scores"
        aria-label={nickname + " best quiz grades"}
      >
        {shown.map((grade) => {
          const passed = grade.correct * 5 >= grade.total * 4;
          return (
            <li key={gradeKey(grade)}>
              <span>{lessonLabel(grade.title, grade.ordinal)}</span>
              <b>{gradePercent((100 * grade.correct) / grade.total)}%</b>
              <small data-passed={passed}>
                {passed ? (
                  "Passed"
                ) : (
                  <>
                    Retry<span className="retry-detail"> needed</span>
                  </>
                )}
              </small>
            </li>
          );
        })}
      </ul>
      {grades.length > 2 && (
        <button
          type="button"
          className="text-button"
          aria-expanded={all}
          aria-label={
            (all
              ? "Show fewer grades for "
              : "Show all " + grades.length + " grades for ") + nickname
          }
          onClick={() => setAll(!all)}
        >
          {all ? "Show fewer grades" : "Show all " + grades.length + " grades"}
        </button>
      )}
    </li>
  );
}

function OwnerGrades({
  grades,
  total,
  query,
  setQuery,
}: {
  grades: Grade[];
  total: number;
  query: string;
  setQuery: (query: string) => void;
}) {
  const [limit, setLimit] = useState(pageSize);
  const groups = new Map<string, Grade[]>();
  for (const grade of grades) {
    const list = groups.get(grade.profile_id);
    if (list) list.push(grade);
    else groups.set(grade.profile_id, [grade]);
  }
  const count = groups.size;
  const displayed = [...groups.entries()].slice(0, limit);
  // Share column labels only when every row shows the very same lessons.
  // Each score still carries its own accessible label for list navigation.
  const first = displayed[0]?.[1] ?? [];
  const common =
    first.length === 2 &&
    displayed.length > 1 &&
    displayed.every(
      ([, group]) =>
        group.length === first.length &&
        group.every(
          (grade, i) =>
            grade.resource_id === first[i].resource_id &&
            lessonLabel(grade.title, grade.ordinal) ===
              lessonLabel(first[i].title, first[i].ordinal),
        ),
    );
  return (
    <>
      <div className="owner-grade-heading">
        <h2>Best quiz grades</h2>
        <span role="status">
          {count > 0
            ? (count > limit ? limit + " of " : "") +
              count +
              (count === 1 ? " athlete" : " athletes")
            : total > 0
              ? "No matching grades."
              : "No submitted attempts yet."}
        </span>
      </div>
      {total > 0 && (
        <input
          type="search"
          aria-label="Find athlete or lesson"
          placeholder="Find athlete or lesson"
          value={query}
          onChange={(event) => {
            setLimit(pageSize);
            setQuery(event.target.value);
          }}
        />
      )}
      {common && (
        <div className="owner-grade-columns" aria-hidden="true">
          <span>Athlete</span>
          <div>
            {first.map((grade) => (
              <span key={gradeKey(grade)}>
                {lessonLabel(grade.title, grade.ordinal)}
              </span>
            ))}
          </div>
        </div>
      )}
      {count > 0 && (
        <ul className="owner-grade-roster" role="list" key={query}>
          {displayed.map(([id, group]) => (
            <AthleteGrades key={id} grades={group} />
          ))}
        </ul>
      )}
      {count > pageSize && (
        <button
          className="button secondary"
          type="button"
          onClick={() => setLimit(limit < count ? limit + pageSize : pageSize)}
        >
          {limit < count ? "Show more athletes" : "Show fewer athletes"}
        </button>
      )}
    </>
  );
}

function ScopedQuizGrades({
  client,
  athlete,
  lesson,
  query,
  setQuery,
}: {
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
    let pending: AbortController | undefined;
    let failed = false;
    let failures = 0;
    const dashboard = !athlete && !lesson;
    async function load() {
      if (pending || failed || !active) return;
      const current = new AbortController();
      pending = current;
      try {
        const [results, members] = await withProgressDeadline(current, Promise.all([
          client.rpc("lesson_quiz_grades", {
            athlete: athlete || null,
            lesson: lesson || null,
          }).abortSignal(current.signal),
          lesson ? client.rpc("lesson_quiz_roster", { lesson }).abortSignal(current.signal) : null,
        ]));
        if (!active) return;
        if (results.error || members?.error) {
          const denied = results.status === 401 || results.status === 403 ||
            results.error?.code === "42501";
          if (denied) setRows([]);
          failed = !dashboard || denied || ++failures >= 3;
          setError(results.error ? "Results could not be loaded." : "Roster could not be loaded.");
        } else {
          failures = 0;
          setError("");
          const grades = results.data || [];
          setRows(old => JSON.stringify(old) === JSON.stringify(grades) ? old : grades);
          if (members) setRoster(members.data || []);
        }
      } catch {
        if (active) {
          failed = !dashboard || ++failures >= 3;
          setError("Results could not be loaded.");
        }
      } finally {
        current.abort();
        pending = undefined;
        if (active) setLoading(false);
      }
    }
    function check() {
      if (!document.hidden) void load();
    }
    void load();
    const timer = dashboard ? window.setInterval(check, 5000) : undefined;
    if (dashboard) document.addEventListener("visibilitychange", check);
    return () => {
      active = false;
      pending?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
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
  const names = athleteNames([...rows, ...roster].map(({profile_id, nickname})=>({id:profile_id,nickname})));
  const grades = [...best.values()].map(row=>({...row, nickname:names.get(row.profile_id) ?? row.nickname})).sort(
    (a, b) =>
      a.nickname.localeCompare(b.nickname) ||
      a.profile_id.localeCompare(b.profile_id) ||
      (lessonSlot(a.ordinal) ?? Infinity) -
        (lessonSlot(b.ordinal) ?? Infinity) ||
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
  const dashboard = !athlete && !lesson;
  if (dashboard && !loading && !error)
    return (
      <OwnerGrades
        grades={visible}
        total={grades.length}
        query={query}
        setQuery={setQuery}
      />
    );
  return (
    <>
      {dashboard ? (
        loading ? (
          <p role="status">Loading quiz grades…</p>
        ) : (
          <h2>Best quiz grades</h2>
        )
      ) : (
        <summary>
          {lesson ? "Quiz results" : "Quiz grades"}
          {loading ? " (loading…)" : error ? "" : " (" + grades.length + ")"}
        </summary>
      )}
      {error && (
        <div>
          <p role="alert">{error}</p>
          <button
            className="button secondary"
            onClick={() => {
              setError("");
              setLoading(true);
              setRetry((n) => n + 1);
            }}
          >
            Retry grades
          </button>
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
              <p key={p.profile_id}>{names.get(p.profile_id) ?? p.nickname} · Awaiting submission</p>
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
      {!loading && rows.length === 0 && !error && (
        <p>No submitted attempts yet.</p>
      )}
      <ul className="quiz-grade-list">
        {visible.map((r) => (
          <li key={gradeKey(r)}>
            <strong>{r.nickname}</strong>{" "}
            <span>{lessonLabel(r.title, r.ordinal)}</span>{" "}
            <b>{gradePercent((100 * r.correct) / r.total)}%</b>{" "}
            <small>
              {r.correct * 5 >= r.total * 4 ? "Passed" : "Retry needed"}
            </small>
          </li>
        ))}
      </ul>
    </>
  );
}
