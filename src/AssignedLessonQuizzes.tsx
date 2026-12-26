import { assignedLessons } from "./videoSlots";
import { lessonCue } from "./sharedCurriculum";
import { PracticeLibrary } from "./PracticeLibrary";
import { withProgressDeadline } from "./progressDeadline";
import { gradePercent, lessonLabel, lessonSlot } from "./lessonIdentity";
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
  ordinal?: number;
  resource_id: string;
  watched: boolean;
  best_percent: number | null;
};
// Compare Central calendar dates, independent of the device time zone and DST.
// A changed date triggers a read only. The server decides what has unlocked.
const central = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric",
});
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
      const { error } = await withProgressDeadline(new AbortController(), client.rpc("finish_lesson_video", {
        athlete,
        lesson: drill.id,
      }));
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
        <AssetPreview drill={drill} readAlong onEnded={() => void saveCompletion()} />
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
  showEmpty = false,
  readOnly,
}: {
  client: SupabaseClient;
  athlete: string;
  player: PrivatePlayer;
  drills: Drill[];
  progress: boolean;
  showEmpty?: boolean;
  readOnly: "parent" | "paused" | null;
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
  const [checked, setChecked] = useState(false);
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
  const latestSave = useRef(0);
  const lastRead = useRef(0);
  // Video completion and quiz saves can finish out of order. Their callbacks
  // must consult the newest read, not the state captured when a save began.
  const lastReadScores = useRef(scores);
  // A confirmed write may reach this browser before the read replica catches
  // up. Keep only unreflected writes for this mounted athlete, never access.
  const awaitingRead = useRef(new Map<string, ProgressRow>());
  const pairedCurriculum = useRef(false);
  const [attempt, setAttempt] = useState<{
    id: string;
    lesson: string;
    questions: QuizQuestion[];
  } | null>(null);
  const opening = useRef<{ lesson: string; controller: AbortController } | null>(null);
  const [timedOut, setTimedOut] = useState<string | null>(null);
  useEffect(() => () => {
    opening.current?.controller.abort("context changed");
  }, [client, athlete, readOnly]);
  const submission = useRef<AbortController | null>(null);
  useEffect(() => () => {
    submission.current?.abort();
  }, [client, athlete, attempt?.id]);
  const finished = result !== null && result.id === attempt?.id;
  const lastDay = useRef(central.format(new Date()));
  useEffect(() => {
    // Preserve quiz answers and pending retries until submission is confirmed.
    if (busy || (attempt && !finished)) return;
    function checkDate() {
      if (document.hidden) return;
      const today = central.format(new Date());
      if (today === lastDay.current) return;
      lastDay.current = today;
      setRefresh(value => value + 1);
    }
    checkDate();
    const interval = window.setInterval(checkDate, 30000);
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, [attempt, busy, finished]);
  useEffect(() => {
    let active = true;
    // Ignore a response that started before a just-confirmed save.
    const revision = latestSave.current;
    lastDay.current = central.format(new Date());
    const readController = new AbortController();
    withProgressDeadline(readController, Promise.all([
      new SharedContent(client).packageIQ(athlete),
      client.rpc("profile_lesson_quizzes", { athlete }),
      client.rpc("athlete_iq_progress", { athlete }),
    ]))
      .then(([included, assigned, results]) => {
        if (!active || revision !== latestSave.current) return;
        if (assigned.error) throw assigned.error;
        if (results.error) throw results.error;
        const nextScores = new Map<string, ProgressRow>(
          (results.data || []).map((row: ProgressRow) => [row.resource_id, row]),
        );
        const ids = new Set(
          (assigned.data || []).map(
            (row: { resource_id: string }) => row.resource_id,
          ),
        );
        const combined = assignedLessons(included, drills, ids);
        for (const [id, expected] of awaitingRead.current) {
          // A missing assignment overrides any local grade or video state.
          const row = nextScores.get(id);
          const received = row &&
            (!expected.watched || row.watched) &&
            (expected.best_percent === null ||
              (row.best_percent != null &&
                Number(row.best_percent) + 1e-9 >= expected.best_percent));
          if (!combined.has(id) || received) {
            awaitingRead.current.delete(id);
            continue;
          }
          const retained = {
            ...expected,
            ...row,
            watched: expected.watched || !!row?.watched,
            best_percent: expected.best_percent === null
              ? row?.best_percent ?? null
              : Math.max(expected.best_percent, row?.best_percent ?? 0),
          };
          nextScores.set(id, retained);
          awaitingRead.current.set(id, retained);
        }
        // The three reads may see different versions of a weekly release.
        // Only display complete, assigned pairs with every earlier quiz passed.
        // Keep single-lesson legacy invitations separate from the paid pathway.
        const numbered = [...nextScores.values()].some((row) => row.ordinal != null);
        if (numbered && (combined.size > 1 || ids.size > 1 || nextScores.size > 1))
          pairedCurriculum.current = true;
        // A multi-lesson release needs matching assignments even before the
        // first progress rows arrive. Unnumbered single invitations still work.
        let incomplete = included.length > 1 && included.some(item=>!ids.has(item.id));
        if (!pairedCurriculum.current) {
          // Legacy progress can omit untouched lessons. Never advance a multiweek
          // list unless both earlier results are present and passing.
          const weeks = new Map<number, Drill[]>();
          for (const item of combined.values()) {
            const week = lessonWeek(item.title);
            if (week) weeks.set(week, [...(weeks.get(week) ?? []), item]);
          }
          if (combined.size > 1 && Math.max(0, ...weeks.keys()) > 1) {
            for (let week = 1; week <= weeks.size; week++) {
              const pair = weeks.get(week);
              if (pair?.length !== 2 ||
                  (week < weeks.size && pair.some(item =>
                    !((nextScores.get(item.id)?.best_percent ?? -1) >= 80)))) {
                incomplete = true;
                break;
              }
            }
          }
          if (incomplete) {
            for (const id of combined.keys()) if (!ids.has(id)) combined.delete(id);
          }
        }
        if (pairedCurriculum.current) {
          const slots = new Map<number, ProgressRow>();
          for (const row of nextScores.values()) {
            const slot = lessonSlot(row.ordinal);
            if (!slot || slots.has(slot) || !ids.has(row.resource_id) ||
                !included.some((d) => d.id === row.resource_id)) {
              incomplete = true;
              break;
            }
            slots.set(slot, row);
          }
          let through = 0;
          while (!incomplete && slots.has(through + 1) && slots.has(through + 2)) {
            through += 2;
            if ([through - 1, through].some((n) => (slots.get(n)?.best_percent ?? -1) < 80))
              break;
          }
          incomplete ||= through !== combined.size || through !== ids.size ||
            through !== nextScores.size;
          if (incomplete) {
            for (const id of combined.keys()) {
              const slot = lessonSlot(nextScores.get(id)?.ordinal);
              if (!slot || slot > through) combined.delete(id);
            }
          }
        }
        lastReadScores.current = nextScores;
        setScores(nextScores);
        const lagged = awaitingRead.current.size > 0 || incomplete;
        if (!lagged) lastRead.current = revision;
        setError(lagged
          ? revision > 0
            ? "Progress saved. Retry to refresh your lessons."
            : "Lessons could not be confirmed. Please retry."
          : "");
        // A partial response cannot announce another week or restore a
        // revoked lesson. Retry the read without repeating a save.
        setChecked(true);
        // A withdrawn lesson must also invalidate a start still in flight.
        // Its eventual reply cannot replace a newer quiz, even on reassignment.
        if (opening.current && !combined.has(opening.current.lesson)) {
          // Detach the old request immediately. Its own deadline still applies.
          opening.current = null;
          setBusy(false);
        }
        setAttempt(current => current && !combined.has(current.lesson) ? null : current);
        setLessons((previous) =>
          [...combined.values()].filter((item) =>
            !lagged || previous.some((lesson) => item.id === lesson.id),
          ).sort((a, b) =>
            a.title.localeCompare(b.title, undefined, { numeric: true }),
          ),
        );
      })
      .catch(() => {
        if (!active || revision !== latestSave.current) return;
        setError(
          lastRead.current < revision
            ? "Progress saved. Retry to refresh your lessons."
            : "Quizzes could not be loaded.",
        );
      });
    return () => {
      active = false;
      readController.abort();
    };
  }, [client, athlete, drills, refresh]);
  // Keep acknowledged changes visible if the subsequent read fails. Only
  // a fresh server response can change the set of available weekly lessons.
  function confirmedSave(lesson: string, percent?: number) {
    latestSave.current += 1;
    const row = awaitingRead.current.get(lesson) ?? lastReadScores.current.get(lesson);
    const updated = {
      ...row,
      resource_id: lesson,
      watched: percent === undefined || row?.watched === true,
      best_percent: percent === undefined
        ? row?.best_percent ?? null
        : Math.max(row?.best_percent ?? 0, percent),
    };
    awaitingRead.current.set(lesson, updated);
    setScores((before) => new Map(before).set(lesson, updated));
    setRefresh((value) => value + 1);
  }
  async function start(lesson: string) {
    if (busy || opening.current || (attempt && !finished)) return;
    const request = { lesson, controller: new AbortController() };
    setTimedOut(null);
    opening.current = request;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await withProgressDeadline(
        request.controller,
        client.rpc("start_lesson_quiz", { athlete, lesson })
          .abortSignal(request.controller.signal),
      );
      if (error) throw error;
      if (opening.current !== request || request.controller.signal.aborted) return;
      setAttempt({ ...data, lesson });
      setResult(null);
    } catch {
      if (opening.current === request) {
        if (request.controller.signal.reason === "context changed") return;
        if (request.controller.signal.aborted) setTimedOut(lesson);
        else setError("This quiz could not be opened for this athlete.");
      }
    } finally {
      if (opening.current === request) {
        opening.current = null;
        setBusy(false);
      }
    }
  }
  // Stable curriculum slots win over editable titles. Legacy, unnumbered
  // endpoints keep their old grouping until the slot-aware response is available.
  const slotOf = (d: Drill) => lessonSlot(scores.get(d.id)?.ordinal);
  const weekOf = (d: Drill) => {
    const slot = slotOf(d);
    return slot ? Math.ceil(slot / 2) : lessonWeek(d.title);
  };
  const ordered = [...lessons].sort(
    (a, b) => (slotOf(a) ?? Infinity) - (slotOf(b) ?? Infinity),
  );
  const week = Math.max(0, ...ordered.map(weekOf));
  const currentLessons = ordered.filter((d) => weekOf(d) === week);
  const earlier = ordered.filter((d) => weekOf(d) !== week);
  const passed = currentLessons.filter(
    (d) => (scores.get(d.id)?.best_percent ?? -1) >= 80,
  ).length;
  // A new pair moves the completed quiz into collapsed history. Keep the
  // submitted result visible, but only after the server returns the new pair.
  const advanced = finished && result.week > 0 && week > result.week &&
    earlier.some((d) => d.id === attempt.lesson);
  useEffect(() => {
    if (!advanced || !weekNotice.current) return;
    weekNotice.current.focus({ preventScroll: true });
    weekNotice.current.scrollIntoView({ block: "center", behavior: "instant" });
  }, [advanced]);
  const unfinished = attempt && !finished
    ? ordered.find((item) => item.id === attempt.lesson)
    : undefined;
  const activeLesson = useRef<HTMLDetailsElement>(null);
  function returnToQuiz() {
    const card = activeLesson.current;
    if (!card) return;
    const history = card.parentElement?.closest("details");
    if (history) history.open = true;
    card.open = true;
    const target = card.querySelector<HTMLElement>('[aria-label="Athlete quiz preview"]');
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "center", behavior: "instant" });
  }
  function lessonCard(d: Drill) {
    const row = scores.get(d.id);
    const best = row?.best_percent;
    const cue = lessonCue(d.title,slotOf(d));
    return (
      <details key={d.id} ref={unfinished?.id === d.id ? activeLesson : null} open={lessons.length === 1}>
        <summary>
          {lessonLabel(d.title,slotOf(d))}
          <small className="lesson-status" data-passed={best != null && best >= 80}>
            {row?.watched ? "Video watched" : "Video to watch"} ·{" "}
            {best == null
              ? "Quiz to do"
              : (best >= 80 ? "Passed" : "Retry needed") +
                " · Best " +
                gradePercent(best) +
                "%"}
          </small>
        </summary>
        {cue && !(attempt?.lesson===d.id && !finished) && (
          <p className="member-fineprint"><strong>Watch for this</strong> · {cue}</p>
        )}
        {d.assetId && !d.assetUrl ? <p role="status">Lesson media unavailable.{" "}
          <button type="button" onClick={() => setRefresh(x => x + 1)}>Retry lesson media</button>
        </p> : readOnly ? <AssetPreview drill={d} readAlong /> : <LessonVideo
          key={JSON.stringify([athlete, d.id])}
          client={client}
          athlete={athlete}
          drill={d}
          watched={row?.watched === true}
          onSaved={() => confirmedSave(d.id)}
        />}
        <LessonHelp client={client} athlete={athlete} lesson={d.id} quiz={attempt?.lesson===d.id && !finished} track />
        {attempt?.lesson === d.id && (
          <QuizPreview
            key={attempt.id}
            questions={attempt.questions}
            submit={async (picks) => {
              if (submission.current) throw Error("Quiz submission in progress.");
              const request = new AbortController();
              submission.current = request;
              setBusy(true);
              try {
                // A timeout can follow a successful write. Only a deliberate
                // retry may send the same attempt and locked answers again.
                const { data, error } = await withProgressDeadline(
                  request,
                  client.rpc("submit_lesson_quiz", {
                    attempt: attempt.id,
                    picks,
                  }).abortSignal(request.signal),
                );
                if (error) throw error;
                const total = attempt.questions.length;
                if (!Number.isInteger(data) || data < 0 || data > total || !total)
                  throw Error("The quiz score was not confirmed.");
                setResult({ id: attempt.id, week, correct: data });
                confirmedSave(d.id, (100 * data) / total);
                return data as number;
              } finally {
                submission.current = null;
                setBusy(false);
              }
            }}
          />
        )}
        {unfinished && unfinished.id !== d.id && (
          <div>
            <p>Finish your open quiz before starting another. Your answers are still on this page.</p>
            <button type="button" className="button secondary" onClick={returnToQuiz}>
              Return to your open quiz
            </button>
          </div>
        )}
        {!readOnly && timedOut === d.id && (
          <p role="alert">The quiz took too long to open. Check your connection and try the quiz again.</p>
        )}
        {!readOnly && (!attempt || finished) && (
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
      {showEmpty && !error && lessons.length === 0 && (
        <div role="status">
          {checked ? (
            <>
              <p>No lessons are available yet. When your coach releases a lesson, it will appear here.</p>
              <button type="button" className="text-button" onClick={() => {
                setChecked(false);
                setRefresh(value=>value+1);
              }}>Check for lessons</button>
            </>
          ) : <p>Checking for lessons…</p>}
        </div>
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
          {readOnly && (
            <p role="status">
              {readOnly === "parent"
                ? "You can preview lessons here. Only the athlete can save video progress and take quizzes."
                : "You can watch lessons. Progress saving and quizzes are paused. Ask your parent to check Athlete permissions, then reopen training."}
            </p>
          )}
          {!readOnly && week > 0 && currentLessons.length === 2 && !error && (
            <p role="status">
              {passed === 2
                ? week === 24
                  ? "All 24 weeks of Football IQ complete. You can review your lessons below."
                  : "Both quizzes passed. New weeks open Mondays at midnight Central. Your highest scores are saved."
                : "Pass both quizzes to advance. You can retake either quiz and keep your highest score."}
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
      <PracticeLibrary key={athlete} client={client} athlete={athlete} refresh={refresh} />
      <WeekOnePractice client={client} athlete={athlete} />
    </>
  );
}
