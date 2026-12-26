import { LessonHelp } from "./AskRepformed";
import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./lessonLayout.css";
import { SharedContent } from "./sharedContent";
import type { Drill } from "./model";
import { AssetPreview } from "./components";
import { QuizPreview, type QuizQuestion } from "./QuizPreview";
import type { PrivatePlayer } from "./accounts";
import { WeekOnePractice } from "./WeekOnePractice";
import { AthleteVideoReview } from "./VideoReview";

type ProgressRow = {
  resource_id: string;
  watched: boolean;
  best_percent: number | null;
};
function lessonWeek(title: string) {
  const match = title.match(/\bLesson\s+(\d+)\b/i);
  return match ? Math.ceil(Number(match[1]) / 2) : 0;
}

// Keep retries attached to the exact athlete and lesson that reached the end.
function LessonVideo({
  client,
  athlete,
  drill,
  watched,
  onSaved,
}: {
  client: SupabaseClient;
  athlete: string;
  drill: Drill;
  watched: boolean;
  onSaved: () => void;
}) {
  const saving = useRef(false);
  const spacePress = useRef<{ video: HTMLVideoElement; paused: boolean } | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");
  async function saveCompletion() {
    if (watched || saving.current) return;
    saving.current = true;
    setStatus("saving");
    try {
      const { error } = await client.rpc("finish_lesson_video", {
        athlete,
        lesson: drill.id,
      });
      if (error) throw error;
      setStatus("idle");
      onSaved();
    } catch {
      setStatus("failed");
    } finally {
      saving.current = false;
    }
  }
  return (
    <>
      <div
        onBlur={() => { spacePress.current = null; }}
        onKeyDown={(event) => {
          const video = event.target;
          if (!(video instanceof HTMLVideoElement) || event.key !== " " ||
              event.defaultPrevented || event.altKey || event.ctrlKey ||
              event.metaKey || event.shiftKey) return;
          event.preventDefault();
          if (!event.repeat) spacePress.current = { video, paused: video.paused };
        }}
        onKeyUp={(event) => {
          if (event.key !== " ") return;
          const press = spacePress.current;
          spacePress.current = null;
          if (!press || press.video !== event.target || event.defaultPrevented ||
              event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          // Let native controls handle key release first. Mobile WebKit may
          // leave the focused video unchanged, so supply only the missing toggle.
          const { video, paused } = press;
          window.setTimeout(() => {
            if (!video.isConnected || document.activeElement !== video ||
                video.paused !== paused || (!paused && video.ended)) return;
            if (paused) void video.play().catch(() => video.focus());
            else video.pause();
          }, 0);
        }}
      >
        <AssetPreview drill={drill} onEnded={() => void saveCompletion()} />
      </div>
      {!watched && status === "saving" && <p role="status">Saving video progress…</p>}
      {!watched && status === "failed" && (
        <div>
          <p role="alert">Video completion could not be saved.</p>
          <button
            className="button secondary"
            type="button"
            onClick={() => void saveCompletion()}
          >
            Retry saving video
          </button>
        </div>
      )}
    </>
  );
}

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
  const [recordingSource, setRecordingSource] = useState(() => ({ client, athlete }));
  const [recording, setRecording] = useState(false);
  if (recordingSource.client !== client || recordingSource.athlete !== athlete) {
    setRecordingSource({ client, athlete });
    setRecording(false);
  }
  useEffect(() => {
    let active = true;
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
  const [scores, setScores] = useState<Map<string, ProgressRow>>(new Map());
  const [result, setResult] = useState<{
    id: string;
    week: number;
    correct: number;
  } | null>(null);
  const weekNotice = useRef<HTMLParagraphElement>(null);
  const [refresh, setRefresh] = useState(0);
  const [attempt, setAttempt] = useState<{
    id: string;
    lesson: string;
    questions: QuizQuestion[];
  } | null>(null);
  const finished = result !== null && result.id === attempt?.id;
  useEffect(() => {
    let active = true;
    Promise.all([
      new SharedContent(client).packageIQ(athlete),
      client.rpc("profile_lesson_quizzes", { athlete }),
      client.rpc("athlete_iq_progress", { athlete }),
    ])
      .then(([included, assigned, results]) => {
        if (!active) return;
        if (assigned.error) throw assigned.error;
        if (results.error) throw results.error;
        setScores(
          new Map(
            (results.data || []).map((row: ProgressRow) => [
              row.resource_id,
              row,
            ]),
          ),
        );
        setError("");
        const ids = new Set(
          (assigned.data || []).map(
            (row: { resource_id: string }) => row.resource_id,
          ),
        );
        const combined = new Map(included.map((d) => [d.id, d]));
        for (const d of drills) if (ids.has(d.id)) combined.set(d.id, d);
        setLessons(
          [...combined.values()].sort((a, b) =>
            a.title.localeCompare(b.title, undefined, { numeric: true }),
          ),
        );
      })
      .catch(() => {
        if (active) setError("Quizzes could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [client, athlete, drills, refresh]);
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
      setResult(null);
    } catch {
      setError("This quiz could not be opened for this athlete.");
    } finally {
      setBusy(false);
    }
  }
  const week = Math.max(0, ...lessons.map((d) => lessonWeek(d.title)));
  const currentLessons = lessons.filter((d) => lessonWeek(d.title) === week);
  const earlier = lessons.filter((d) => lessonWeek(d.title) !== week);
  const passed = currentLessons.filter(
    (d) => (scores.get(d.id)?.best_percent ?? -1) >= 80,
  ).length;
  // A new pair moves the completed quiz into collapsed history. Keep the
  // submitted result visible, but only after the server returns the new pair.
  const advanced = finished && result.week > 0 && week > result.week;
  useEffect(() => {
    if (!advanced || !weekNotice.current) return;
    weekNotice.current.focus({ preventScroll: true });
    weekNotice.current.scrollIntoView({ block: "center", behavior: "instant" });
  }, [advanced]);
  function lessonCard(d: Drill) {
    const row = scores.get(d.id);
    const best = row?.best_percent;
    return (
      <details key={d.id} open={lessons.length === 1}>
        <summary>
          {d.title.replace(/^Repformed Football IQ\s*\|\s*/i, "")}
          <small className="lesson-status" data-passed={best != null && best >= 80}>
            {row?.watched ? "Video watched" : "Video to watch"} ·{" "}
            {best == null
              ? "Quiz to do"
              : (best >= 80 ? "Passed" : "Retry needed") +
                " · Best " +
                Math.round(best) +
                "%"}
          </small>
        </summary>
        <LessonVideo
          key={JSON.stringify([athlete, d.id])}
          client={client}
          athlete={athlete}
          drill={d}
          watched={row?.watched === true}
          onSaved={() => setRefresh((value) => value + 1)}
        />
        <LessonHelp client={client} athlete={athlete} lesson={d.id} quiz={attempt?.lesson===d.id && !finished} track />
        {attempt?.lesson === d.id && (
          <QuizPreview
            key={attempt.id}
            questions={attempt.questions}
            submit={async (picks) => {
              const { data, error } = await client.rpc("submit_lesson_quiz", {
                attempt: attempt.id,
                picks,
              });
              if (error) throw error;
              setResult({ id: attempt.id, week, correct: data as number });
              setRefresh((value) => value + 1);
              return data as number;
            }}
          />
        )}
        {(attempt?.lesson !== d.id || finished) && (
          <button
            className="button"
            disabled={busy}
            onClick={() => void start(d.id)}
          >
            {best != null || (finished && attempt?.lesson === d.id)
              ? "Retake quiz"
              : "Take quiz"}
          </button>
        )}
        {recording && (
          <details>
            <summary>Upload recording</summary>
            <WeekOnePractice client={client} athlete={athlete} recordingOnly />
            <AthleteVideoReview client={client} player={player} drills={[d]} />
          </details>
        )}
      </details>
    );
  }
  return (
    <>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setRefresh((value) => value + 1)}
          >
            Retry
          </button>
        </p>
      )}
      {lessons.length > 0 && (
        <section
          className="iq-lessons"
          aria-label={progress ? "Football IQ progress" : "Lessons"}
        >
          {advanced && attempt && (
            <p role="status" ref={weekNotice} tabIndex={-1}>
              Quiz saved. {result.correct} of {attempt.questions.length} correct.
              {" "}Week {week} is now open.
            </p>
          )}
          <h2>{week ? "Football IQ · Week " + week : "Football IQ"}</h2>
          {week > 0 && (
            <p className="lesson-week-status">
              {passed} of {currentLessons.length} quizzes passed · 80% to pass
            </p>
          )}
          {currentLessons.map(lessonCard)}
          {earlier.length > 0 && (
            <details>
              <summary>Other available lessons ({earlier.length})</summary>
              {earlier.map(lessonCard)}
            </details>
          )}
        </section>
      )}
      <WeekOnePractice client={client} athlete={athlete} />
    </>
  );
}
