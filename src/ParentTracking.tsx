import { FamilyLessonGuide } from "./FamilyLessonGuide";
import { PracticeLibrary } from "./PracticeLibrary";
import { withProgressDeadline } from "./progressDeadline";
import { PracticePreview } from "./practicePreview";
import { gradePercent, lessonLabel } from "./lessonIdentity";
import {LessonHelp,ProgressHelp} from "./AskRepformed";
import { FamilyPracticeClip } from "./FamilyPracticeClip";
import { WeekOnePractice, type WeekOneItem } from "./WeekOnePractice";
import { useContext, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PrivatePlayer } from "./accounts";
import type { Drill } from "./model";
import { SharedContent } from "./sharedContent";
import { AssetPreview } from "./components";
import { AthleteVideoReview } from "./VideoReview";

import "./progressCalendar.css";

type Entry = {
  id: string;
  title: string;
  n: number;
  watched: boolean;
  best: number | null;
  attempts: { date: string; grade: number }[] | null;
};
type Calendar = {
  field_cards?: (WeekOneItem & {wk: number})[];
  monday: string;
  week: number;
  lessons: Entry[];
  profile_id?: string;
  access_started_at?: string;
};

// Never render a contradictory paid calendar. Ask for a fresh read instead
// of showing an old grade, restoring withdrawn access or unlocking a week.
function consistentCalendar(next: Calendar, athlete: string, prior?: Calendar) {
  if (!Array.isArray(next.lessons)) return false;
  const valid = (score: number) => Number.isFinite(score) && score >= 0 && score <= 100;
  // Invitation calendars round attempt history. Compare exact best grades
  // by lesson ID within this athlete's mounted calendar, never rounded attempts.
  if (next.profile_id === undefined && next.access_started_at === undefined) {
    if (prior?.profile_id) return false;
    const byLesson = new Map<string, number | null>();
    for (const row of next.lessons) {
      if (!row?.id || byLesson.has(row.id) ||
          (row.best !== null && !valid(row.best))) return false;
      byLesson.set(row.id, row.best);
    }
    return !prior || prior.lessons.every(row => {
      const best = byLesson.get(row.id);
      return row.best === null || (best != null && best >= row.best);
    });
  }
  if (
    next.profile_id !== athlete ||
    !next.access_started_at ||
    !Number.isFinite(Date.parse(next.access_started_at)) ||
    !Number.isInteger(next.week) ||
    next.week < 1 || next.week > 24 ||
    next.lessons.length !== next.week * 2
  ) return false;

  const start = Date.parse(next.access_started_at);
  const previousStart = prior?.access_started_at && prior.profile_id === athlete
    ? Date.parse(prior.access_started_at) : undefined;
  if (previousStart !== undefined && start < previousStart) return false;
  const earlier = start === previousStart ? prior?.lessons : undefined;
  const ids = new Set<string>();
  return next.lessons.every((row, index) => {
    if (!row?.id || ids.has(row.id) || row.n !== index + 1) return false;
    ids.add(row.id);
    if (row.best !== null && !valid(row.best)) return false;
    if (Math.ceil(row.n / 2) < next.week &&
        (row.best === null || row.best < 80)) return false;
    const attempts = row.attempts ?? [];
    if (!Array.isArray(attempts) ||
        attempts.some(a => !valid(a?.grade) || !(Date.parse(a.date) >= start)))
      return false;
    const best = attempts.reduce<number | null>(
      (prev, a) => Math.max(prev ?? 0, a.grade), null,
    );
    if (best !== row.best) return false;
    const last = earlier?.find(item => item.id === row.id);
    return last?.best == null || (best !== null && best >= last.best);
  });
}
function calendarTitle(row: Entry, calendar: Calendar) {
  const plain = lessonLabel(row.title);
  // Keep unique custom titles. Use the calendar slot for a duplicated or
  // numbered title, so an edit cannot move a lesson to another week.
  const needsNumber = /^Lesson\s+\d+\b/i.test(plain) ||
    calendar.lessons.some(other => other.id !== row.id &&
      lessonLabel(other.title,1) === lessonLabel(row.title,1));
  return needsNumber ? lessonLabel(row.title,row.n) : plain;
}
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
function weekDates(first: string, week: number) {
  const start = new Date(first + "T12:00:00Z");
  start.setUTCDate(start.getUTCDate() + 7 * (week - 1));
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 6);
  return shortDate.format(start) + " – " + shortDate.format(end);
}

const chicagoDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
type Activity = { date: string; title: string; kind: string };
type PracticeReport = {
  created_at: string;
  drill_ids: string[];
  status: string;
};
function WeeklyChecklist({
  calendar,
  plan,
  assigned,
  reports,
  weekOne,
}: {
  calendar: Calendar;
  plan: string;
  assigned: Drill[];
  reports: PracticeReport[];
  weekOne: WeekOneItem[];
}) {
  const first = new Date(calendar.monday + "T12:00:00Z");
  first.setUTCDate(first.getUTCDate() + 7 * (calendar.week - 1));
  const firstDay = first.toISOString().slice(0, 10);
  const next = new Date(first);
  next.setUTCDate(next.getUTCDate() + 7);
  const nextDay = next.toISOString().slice(0, 10);
  const completed = new Set(
    reports
      .filter((r) => {
        const day = chicagoDay.format(new Date(r.created_at));
        return day >= firstDay && day < nextDay && r.status !== "needs_repeat";
      })
      .flatMap((r) => r.drill_ids),
  );
  const lessons = calendar.lessons.filter(
    (l) => Math.ceil(l.n / 2) === calendar.week,
  );
  const movement = ["Fundamentals", "Position Development", "Elite"].includes(
    plan,
  );
  const position = ["Position Development", "Elite"].includes(plan);
  const cards = calendar.field_cards?.filter(c=>c.wk===calendar.week) ?? [];
  const practice = cards.length ? [] : assigned.filter((d) =>
    d.positions.length ? position : movement,
  );
  const preview = useContext(PracticePreview);
  const drills = cards.length ? cards : calendar.week === 1 ? weekOne.filter(i=>i.kind !== "Sample recording") : [];
  const samples = preview ? [] : drills;
  const total = lessons.length * 2 + practice.length + samples.length;
  const finished = lessons.reduce((count, lesson) =>
    count + Number(lesson.watched) + Number(lesson.best !== null && lesson.best >= 80), 0
  ) + practice.filter(drill => completed.has(drill.id)).length + samples.filter(i=>i.finished_at).length;
  return (
    <section className="rf-week-check">
      <header><h3>Week {calendar.week} checklist</h3><small>{weekDates(calendar.monday, calendar.week)}</small></header>
      {total > 0 && <div className="rf-week-meter">
        <strong>{finished === total ? "Week complete" : (total - finished) + (total - finished === 1 ? " activity left" : " activities left")}</strong>
        <span>{finished} of {total} complete</span>
        <progress aria-label="Weekly activities completed" value={finished} max={total} />
      </div>}
      {preview && drills.length > 0 && <p>Optional practice previews do not count toward this week’s total.</p>}
      {total > 0 && <ProgressHelp week={calendar.week} passed={lessons.filter(l=>l.best!==null && l.best>=80).length} remaining={[
        ...lessons.flatMap(l=>{const title=calendarTitle(l,calendar);return [...(!l.watched?["watch "+title]:[]),...(l.best===null||l.best<80?["pass the "+title+" quiz"]:[])]}),
        ...samples.filter(i=>!i.finished_at).map(i=>i.title),...practice.filter(d=>!completed.has(d.id)).map(d=>d.title)
      ]}/>}
      <ul>
        {lessons.map(l => (
          <li key={l.id}>
            <strong>{calendarTitle(l,calendar)}</strong>
            <div className="rf-step-line">
              <span data-done={l.watched}>Video {l.watched ? "watched" : "pending"}</span>
              <span data-done={l.best !== null && l.best >= 80}>{l.best === null ? "Quiz pending" :
                (l.best >= 80 ? "Quiz passed" : "Retry quiz") + " · Best " + gradePercent(l.best) + "%"}</span>
            </div>
          </li>
        ))}
        {samples.map(i=><li key={i.item}><strong>{i.title}</strong><div className="rf-step-line"><span data-done={!!i.finished_at}>{i.kind} · {i.finished_at ? "Complete" : "Pending"}</span></div></li>)}
        {practice.map(d => <li key={d.id}><strong>{d.title}</strong>
          <div className="rf-step-line"><span data-done={completed.has(d.id)}>
            {d.positions.length ? "Position drill" : "Movement workout"} · {completed.has(d.id) ? "Complete" : "Pending"}
          </span></div></li>)}
      </ul>
      {!lessons.length && <p>Football IQ lessons pending publication.</p>}
      {movement && !drills.some(i=>i.kind==="Movement workout") && !practice.some((d) => !d.positions.length) && (
        <p>Movement workouts awaiting assignment.</p>
      )}
      {position && !drills.some(i=>i.kind==="Position drill") && !practice.some((d) => d.positions.length) && (
        <p>Position drills awaiting assignment.</p>
      )}
    </section>
  );
}
function ProgressCalendar({
  calendar,
  activity,
  checklist,
}: {
  calendar: Calendar;
  activity: Activity[];
  checklist: React.ReactNode;
}) {
  const [picked, setPicked] = useState("");
  const start = new Date(calendar.monday + "T12:00:00Z");
  start.setUTCDate(start.getUTCDate() + (calendar.week - 1) * 7);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  const [offset, move] = useState(0);
  const month = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + offset, 1, 12),
  );
  const days = new Date(
    Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const pad = (month.getUTCDay() + 6) % 7;
  const today = chicagoDay.format(new Date());
  const quizzes = calendar.lessons.flatMap((l) =>
    (l.attempts || []).map((a) => ({
      ...a,
      kind: "Quiz",
      title: calendarTitle(l,calendar),
      day: chicagoDay.format(new Date(a.date)),
    })),
  );
  const events = [
    ...quizzes,
    ...activity.map((a) => ({
      ...a,
      grade: null,
      day: chicagoDay.format(new Date(a.date)),
    })),
  ];
  const monthKey = month.toISOString().slice(0, 7);
  const list = events
    .filter((e) => e.day.startsWith(monthKey))
    .sort((a, b) => a.date.localeCompare(b.date));
  const daily = list.filter((event) => event.day === picked);
  function changeMonth(delta: number) {
    setPicked("");
    move(offset + delta);
  }
  return (
    <aside className="rf-calendar">
      <h2>Progress calendar</h2>
      <div className="rf-month">
        <button aria-label="Previous month" onClick={() => changeMonth(-1)}>
          ‹
        </button>
        <strong>
          {month.toLocaleDateString("en-US", {
            timeZone: "UTC",
            month: "long",
            year: "numeric",
          })}
        </strong>
        <button aria-label="Next month" onClick={() => changeMonth(1)}>
          ›
        </button>
      </div>
      <div className="rf-dates">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <small key={d}>{d}</small>
        ))}
        {Array.from({ length: pad }, (_, i) => (
          <span key={"pad" + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = new Date(month);
          d.setUTCDate(i + 1);
          const key = d.toISOString().slice(0, 10);
          const currentWeek = d >= start && d <= end ? "current-week" : "";
          const currentDate = today === key ? "date" : undefined;
          if (!list.some((event) => event.day === key)) {
            return <span key={key} className={currentWeek} aria-current={currentDate}>{i + 1}</span>;
          }
          return (
            <button
              type="button"
              aria-label={key + " completed activity"}
              aria-pressed={key === picked}
              onClick={() => setPicked(key === picked ? "" : key)}
              key={key}
              aria-current={currentDate}
              className={currentWeek}
            >
              {i + 1}
              <b aria-hidden="true">•</b>
            </button>
          );
        })}
      </div>
      <p className="rf-key">Highlighted dates show the current training week.{list.length > 0 && " Select a dotted day to see completed activity."}</p>
      {daily.length > 0 && <section aria-live="polite">
        <h3>{shortDate.format(new Date(picked + "T12:00:00Z"))} activity</h3>
        <ul>
          {daily.map((e, i) => (
            <li key={i}>
              {e.kind} · {e.title}{" "}
              {e.grade !== null && <strong>{gradePercent(e.grade)}%</strong>}
            </li>
          ))}
        </ul>
      </section>}
      {checklist}
    </aside>
  );
}
function LocalRecording({ save }: { save: (id: string) => Promise<void> }) {
  const [recordId, setRecordId] = useState("");
  const [note, setNote] = useState("");
  const [clip, setClip] = useState<File | null>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const deviceDownload = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const video = preview.current;
    const download = deviceDownload.current;
    if (!clip || !video || !download) return;
    const value = URL.createObjectURL(clip);
    video.src = value;
    download.href = value;
    return () => URL.revokeObjectURL(value);
  }, [clip]);
  return (
    <div>
      <p>
        Record and review a clip on this device. Junior video submissions to a
        coach are currently closed.
      </p>
      <label>
        Record a video{" "}
        <input
          type="file"
          accept="video/*"
          capture="environment"
          onChange={(e) => {
            setClip(e.target.files?.[0] || null);
            setRecordId(crypto.randomUUID());
            setNote("");
          }}
        />
      </label>
      {clip && (
        <div>
          <video ref={preview} style={{ maxWidth: "100%" }} controls playsInline />
          <a
            className="text-button"
            ref={deviceDownload}
            download={clip.name}
            onClick={() => {
              void save(recordId)
                .then(() => setNote("Added to the calendar."))
                .catch(() =>
                  setNote("Calendar save failed. Select Save clip to retry."),
                );
            }}
          >
            Save clip to device
          </a>
          <p role="status">{note}</p>
        </div>
      )}
    </div>
  );
}

export function ParentTracking({
  guided = false,
  client,
  player,
}: {
  guided?: boolean;
  client: SupabaseClient;
  player: PrivatePlayer;
}) {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const confirmedCalendar = useRef<Calendar | undefined>(undefined);
  const [drills, setDrills] = useState<Drill[]>([]);
  const [plan, setPlan] = useState("");
  const [reports, setReports] = useState<PracticeReport[]>([]);
  const [weekOne,setWeekOne] = useState<WeekOneItem[]>([]);
  const [extra, setExtra] = useState<Drill[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [revision, refreshActivity] = useState(0);
  const [elite, setElite] = useState(false);
  const [canSubmit, setCanSubmit] = useState(false);
  const [failed, setFailed] = useState(false);
  const [opened, setOpened] = useState("");
  useEffect(() => {
    let active = true;
    let pending: AbortController | undefined;
    const athlete = player.id;
    let ready = false;
    // Recheck only the calendar. Expensive media and activity reads are needed
    // only on a changed report, focus, or an explicit refresh.
    async function poll() {
      if (!active || !ready || pending || document.hidden) return;
      const current = new AbortController();
      pending = current;
      try {
        const report = await withProgressDeadline(current,
          client.rpc("parent_iq_calendar", { athlete }).abortSignal(current.signal),
        );
        if (!active || pending !== current) return;
        if (report.error || !report.data ||
            !consistentCalendar(report.data, athlete, confirmedCalendar.current))
          throw Error("Calendar unavailable");
        const previous = confirmedCalendar.current;
        const next: Calendar = report.data;
        if (JSON.stringify(previous) === JSON.stringify(next)) return;
        // Grade changes alone must not replace the signed URL of a playing video.
        const structure = (value: Calendar) => JSON.stringify({
          ...value,
          lessons: value.lessons.map(({ id, title, n }) => ({ id, title, n })),
        });
        if (previous && structure(previous) === structure(next)) {
          confirmedCalendar.current = next;
          setCalendar(next);
        } else {
          void refresh();
        }
      } catch {
        if (active && pending === current) {
          ready = false;
          setFailed(true);
        }
      } finally {
        current.abort();
        if (pending === current) pending = undefined;
      }
    }
    async function refresh() {
      ready = false;
      pending?.abort();
      const current = new AbortController();
      pending = current;
      const { signal } = current;
      try {
        const [
          report,
          media,
          record,
          submit,
          pkg,
          assigned,
          completed,
          workouts,
          practice,
        ] = await withProgressDeadline(current, Promise.all([
          client.rpc("parent_iq_calendar", { athlete }).abortSignal(signal),
          new SharedContent(client).packageIQ(athlete, signal),
          client.rpc("athlete_has_recording", { athlete }).abortSignal(signal),
          client.rpc("can_submit_athlete_video", { target_profile: athlete }).abortSignal(signal),
          client.rpc("family_progress_package", { athlete }).abortSignal(signal),
          new SharedContent(client).listForPlayer(athlete, signal),
          client.rpc("family_completed_activity", { athlete }).abortSignal(signal),
          client
            .from("athlete_workouts")
            .select("created_at, drill_ids, status")
            .eq("profile_id", athlete)
            .order("created_at", { ascending: false }).abortSignal(signal),
          client.rpc("showcase_week_one",{athlete}).abortSignal(signal),
        ]));
        // Missing plan or practice data would silently shrink the checklist
        // and could mark an unfinished week complete.
        if (workouts.error || completed.error || report.error || !report.data ||
            pkg.error || practice.error || !Array.isArray(practice.data))
          throw Error();
        if (active && current === pending) {
          if (!consistentCalendar(report.data, athlete, confirmedCalendar.current))
            throw Error("Inconsistent calendar response");
          ready = true;
          confirmedCalendar.current = report.data;
          setReports(workouts.data || []);
          setActivity([...(completed.data || []), ...((report.data as Calendar).field_cards ?? []).filter(c=>c.finished_at).map(c=>({date:c.finished_at!,title:c.title,kind:c.kind})), ...(practice.data || []).filter((i: WeekOneItem)=>i.finished_at).map((i: WeekOneItem)=>({date:i.finished_at!,title:i.title,kind:i.kind}))]);
          setWeekOne(practice.data || []);
          setPlan(pkg.data || "");
          setExtra(assigned.filter((d) => !media.some((i) => i.id === d.id)));
          setCalendar(report.data);
          setDrills(media);
          setElite(record.data === true);
          setCanSubmit(submit.data === true);
          setFailed(false);
        }
      } catch {
        if (active && current === pending) setFailed(true);
      } finally {
        current.abort();
        if (pending === current) pending = undefined;
      }
    }
    void refresh();
    const timer = window.setInterval(poll, 5000);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      pending?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [client, player.id, revision]);
  if (failed)
    return (
      <section className="panel" aria-label="Progress recovery">
        <p role="alert">Progress could not be loaded.</p>
        <button
          className="button secondary"
          onClick={() => {
            setFailed(false);
            setCalendar(null);
            refreshActivity((value) => value + 1);
          }}
        >
          Retry progress
        </button>
      </section>
    );
  if (!calendar) return <p role="status">Loading progress…</p>;
  const weeks = Array.from(
    new Set([
      ...calendar.lessons.map((row) => Math.ceil(row.n / 2)),
      calendar.week,
    ]),
  ).sort((a, b) => b - a);
  const history = weeks.filter((week) => week !== calendar.week);
  const weekSection = (w: number) => (
    <section key={w} aria-label={"Week " + w}>
      <h3>Football IQ · Week {w}</h3>
      {!calendar.lessons.some((row) => Math.ceil(row.n / 2) === w) && (
        <p>Lessons pending publication.</p>
      )}
      {calendar.lessons
        .filter((row) => Math.ceil(row.n / 2) === w)
        .map((row) => {
          const drill = drills.find((d) => d.id === row.id);
          const title = calendarTitle(row, calendar);
          const reviewKey = JSON.stringify(["rf.family.review.v1", player.owner_id, player.id,
            calendar.access_started_at ?? calendar.monday, w, row.id, row.n]);
          return (
            <article key={row.id} className="rf-lesson">
              {drill ? (
                <button
                  className="button secondary"
                  aria-expanded={opened === row.id}
                  onClick={() =>
                    setOpened(opened === row.id ? "" : row.id)
                  }
                >
                  {title}
                </button>
              ) : (
                <strong>{title}</strong>
              )}
              <p>
                {row.watched ? "Video completed" : "Video incomplete"} ·{" "}
                {row.best === null
                  ? "Quiz pending"
                  : "Best grade " +
                    gradePercent(row.best) +
                    "% · " +
                    (row.best >= 80 ? "Passed" : "Retry needed")}
              </p>
              {!!row.attempts?.length && (
                <details>
                  <summary>Quiz grades ({row.attempts.length})</summary>
                  <ul>
                    {row.attempts.map((a, i) => (
                      <li key={i}>
                        {new Date(a.date).toLocaleDateString("en-US", {
                          timeZone: "America/Chicago",
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}{" "}
                        · {gradePercent(a.grade)}%
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {drill && opened === row.id && (
                <div>
                  <AssetPreview drill={drill} />
                  {guided && w === calendar.week && plan && drill.assetUrl && (
                    <FamilyLessonGuide key={reviewKey} storageKey={reviewKey}
                      ordinal={row.n} plan={plan} position={player.position} />
                  )}
                  <LessonHelp client={client} athlete={player.id} lesson={row.id} />
                  {elite && (
                    <details>
                      <summary>Record video</summary>
                      <details><summary>Try a sample upload</summary><WeekOnePractice client={client} athlete={player.id} recordingOnly onSaved={()=>refreshActivity(v=>v+1)} /></details>
                      {canSubmit && window.location.origin === "https://repformed-v2-stage-20261216.pages.dev" &&
                        weekOne.some(item => item.item === "recording") && (
                          <FamilyPracticeClip manageOnly key={row.id} client={client} athlete={player.id}
                            lesson={row.id} onSaved={()=>refreshActivity(v=>v+1)} />
                        )}
                      {canSubmit ? (
                        <AthleteVideoReview
                          client={client}
                          player={player}
                          drills={[drill]}
                        />
                      ) : weekOne.some(item => item.item === "recording") ? (
                        <FamilyPracticeClip key={row.id} client={client} athlete={player.id} lesson={row.id} onSaved={()=>refreshActivity(v=>v+1)} />
                      ) : (
                        <LocalRecording
                          save={async (id) => {
                            const { error } = await client.rpc(
                              "note_device_recording",
                              {
                                athlete: player.id,
                                lesson: row.id,
                                recording: id,
                              },
                            );
                            if (error) throw error;
                            refreshActivity((v) => v + 1);
                          }}
                        />
                      )}
                    </details>
                  )}
                </div>
              )}
            </article>
          );
        })}
    </section>
  );
  return (
    <section className="rf-progress">
      <div className="rf-main">
        <header className="rf-overview">
          <span>{plan} membership</span>
          <h2>Week {calendar.week}</h2>
          <p>{weekDates(calendar.monday, calendar.week)}</p>
          <strong>
            {
              calendar.lessons.filter(
                (l) =>
                  Math.ceil(l.n / 2) === calendar.week &&
                  l.best !== null &&
                  l.best >= 80,
              ).length
            }{" "}
            of 2 quizzes passed
          </strong>
        </header>
        {weekSection(calendar.week)}
        {history.length > 0 && (
          <details className="rf-history" key={"history:" + player.id}>
            <summary>Earlier weeks ({history.length})</summary>
            {history.map(weekSection)}
          </details>
        )}
        <PracticeLibrary key={"practice:" + player.id} client={client} athlete={player.id} refresh={0} onSaved={()=>refreshActivity(v=>v+1)} />
        <WeekOnePractice key={"sample:" + player.id} client={client} athlete={player.id} onSaved={()=>refreshActivity(v=>v+1)} />
        {plan && plan !== "Foundation" && extra.length > 0 && (
          <section>
            <h3>Assigned training</h3>
            {extra.map((d) => (
              <details key={d.id}>
                <summary>{d.title}</summary>
                <AssetPreview drill={d} />
              </details>
            ))}
          </section>
        )}
        {elite && (
          <section className="rf-training">
            <h3>Elite recordings</h3>
            <p>Open a lesson and select Record video to save a clip with that lesson.</p>
          </section>
        )}
      </div>
      <ProgressCalendar
        key={player.id}
        calendar={calendar}
        activity={activity}
        checklist={
          <WeeklyChecklist
            calendar={calendar}
            plan={plan}
            assigned={extra}
            weekOne={weekOne}
            reports={reports}
          />
        }
      />
    </section>
  );
}
