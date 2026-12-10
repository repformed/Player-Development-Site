import { useEffect, useState } from "react";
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
type Calendar = { monday: string; week: number; lessons: Entry[] };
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
}: {
  calendar: Calendar;
  plan: string;
  assigned: Drill[];
  reports: PracticeReport[];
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
  const rows = lessons.flatMap((l) => {
    const title = l.title.split("|").pop()?.trim() || l.title;
    return [
      {
        key: l.id + "-video",
        title: title + " · Video",
        done: l.watched,
        status: l.watched ? "Watched" : "Watch lesson",
      },
      {
        key: l.id + "-quiz",
        title: title + " · Quiz",
        done: l.best !== null && l.best >= 80,
        status:
          l.best === null
            ? "Take quiz"
            : (l.best >= 80 ? "Passed" : "Retry quiz") +
              " · Best " +
              Number(l.best.toFixed(1)) +
              "%",
      },
    ];
  });
  const movement = ["Fundamentals", "Position Development", "Elite"].includes(
    plan,
  );
  const position = ["Position Development", "Elite"].includes(plan);
  const practice = assigned.filter((d) =>
    d.positions.length ? position : movement,
  );
  for (const d of practice)
    rows.push({
      key: d.id,
      title: d.title,
      done: completed.has(d.id),
      status: completed.has(d.id)
        ? "Completed"
        : d.positions.length
          ? "Position drill"
          : "Movement workout",
    });
  return (
    <section className="rf-week-check">
      <h3>Week {calendar.week} checklist</h3>
      <p>{weekDates(calendar.monday, calendar.week)}</p>
      {[false, true].map((done) => {
        const group = rows.filter((r) => r.done === done);
        return (
          group.length > 0 && (
            <div key={String(done)}>
              <strong>
                {done ? "Completed" : "Still to do"} ({group.length})
              </strong>
              <ul>
                {group.map((r) => (
                  <li key={r.key}>
                    <span>{r.title}</span>
                    <small>{r.status}</small>
                  </li>
                ))}
              </ul>
            </div>
          )
        );
      })}
      {!lessons.length && <p>Football IQ lessons pending publication.</p>}
      {movement && !practice.some((d) => !d.positions.length) && (
        <p>Movement workouts awaiting assignment.</p>
      )}
      {position && !practice.some((d) => d.positions.length) && (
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
      title: l.title.split("|").pop()?.trim(),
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
  const selected = picked.startsWith(monthKey)
    ? picked
    : today.startsWith(monthKey)
      ? today
      : list[list.length - 1]?.day || monthKey + "-01";
  const daily = list.filter((e) => e.day === selected);
  return (
    <aside className="rf-calendar">
      <h2>Progress calendar</h2>
      <div className="rf-month">
        <button aria-label="Previous month" onClick={() => move(offset - 1)}>
          ‹
        </button>
        <strong>
          {month.toLocaleDateString("en-US", {
            timeZone: "UTC",
            month: "long",
            year: "numeric",
          })}
        </strong>
        <button aria-label="Next month" onClick={() => move(offset + 1)}>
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
          return (
            <button
              type="button"
              aria-label={key}
              aria-pressed={key === selected}
              onClick={() => setPicked(key)}
              key={key}
              aria-current={today === key ? "date" : undefined}
              className={d >= start && d <= end ? "current-week" : ""}
            >
              {i + 1}
              {list.some((e) => e.day === key) && (
                <b aria-label="Completed activity">•</b>
              )}
            </button>
          );
        })}
      </div>
      <p className="rf-key">Highlighted dates · Current training week</p>
      {checklist}
      <h3>{shortDate.format(new Date(selected + "T12:00:00Z"))} activity</h3>
      {daily.length ? (
        <ul>
          {daily.map((e, i) => (
            <li key={i}>
              {e.kind} · {e.title}{" "}
              {e.grade !== null && <strong>{e.grade}%</strong>}
            </li>
          ))}
        </ul>
      ) : (
        <p>No completed activity on this day.</p>
      )}
    </aside>
  );
}
function LocalRecording({ save }: { save: (id: string) => Promise<void> }) {
  const [recordId, setRecordId] = useState("");
  const [note, setNote] = useState("");
  const [clip, setClip] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!clip) return;
    const value = URL.createObjectURL(clip);
    setUrl(value);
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
      {clip && url && (
        <div>
          <video style={{ maxWidth: "100%" }} src={url} controls playsInline />
          <a
            className="text-button"
            href={url}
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
  client,
  player,
}: {
  client: SupabaseClient;
  player: PrivatePlayer;
}) {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [drills, setDrills] = useState<Drill[]>([]);
  const [plan, setPlan] = useState("");
  const [reports, setReports] = useState<PracticeReport[]>([]);
  const [extra, setExtra] = useState<Drill[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [revision, refreshActivity] = useState(0);
  const [elite, setElite] = useState(false);
  const [canSubmit, setCanSubmit] = useState(false);
  const [failed, setFailed] = useState(false);
  const [opened, setOpened] = useState("");
  useEffect(() => {
    let active = true;
    const athlete = player.id;
    async function refresh() {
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
        ] = await Promise.all([
          client.rpc("parent_iq_calendar", { athlete }),
          new SharedContent(client).packageIQ(athlete),
          client.rpc("athlete_has_recording", { athlete }),
          client.rpc("can_submit_athlete_video", { target_profile: athlete }),
          client.rpc("family_progress_package", { athlete }),
          new SharedContent(client).listForPlayer(athlete),
          client.rpc("family_completed_activity", { athlete }),
          client
            .from("athlete_workouts")
            .select("created_at, drill_ids, status")
            .eq("profile_id", athlete)
            .order("created_at", { ascending: false }),
        ]);
        if (workouts.error || completed.error || report.error || !report.data)
          throw Error();
        if (active) {
          setReports(workouts.data || []);
          setActivity(completed.data || []);
          setPlan(pkg.data || "");
          setExtra(assigned.filter((d) => !media.some((i) => i.id === d.id)));
          setCalendar(report.data);
          setDrills(media);
          setElite(record.data === true);
          setCanSubmit(submit.data === true);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      }
    }
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [client, player.id, revision]);
  if (failed) return <p role="alert">Progress could not be loaded.</p>;
  if (!calendar) return <p role="status">Loading progress…</p>;
  const weeks = Array.from(
    new Set([
      ...calendar.lessons.map((row) => Math.ceil(row.n / 2)),
      calendar.week,
    ]),
  ).sort((a, b) => b - a);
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
        {weeks.map((w) => (
          <section key={w} aria-label={"Week " + w}>
            <h3>Football IQ · Week {w}</h3>
            {!calendar.lessons.some((row) => Math.ceil(row.n / 2) === w) && (
              <p>Lessons pending publication.</p>
            )}
            {calendar.lessons
              .filter((row) => Math.ceil(row.n / 2) === w)
              .map((row) => {
                const drill = drills.find((d) => d.id === row.id);
                const title = row.title.replace(
                  /^Repformed Football IQ\s*\|\s*/i,
                  "",
                );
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
                          Math.round(row.best) +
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
                              · {a.grade}%
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {drill && opened === row.id && (
                      <div>
                        <AssetPreview drill={drill} />
                        {elite && (
                          <details>
                            <summary>Record video</summary>
                            {canSubmit ? (
                              <AthleteVideoReview
                                client={client}
                                player={player}
                                drills={[drill]}
                              />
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
        ))}
        {["Fundamentals", "Position Development", "Elite"].includes(plan) && (
          <section className="rf-training">
            <h3>Fundamental movement</h3>
            <p>2 trainings per week</p>
          </section>
        )}
        {["Position Development", "Elite"].includes(plan) && (
          <section className="rf-training">
            <h3>Position drills</h3>
            <p>2 position-specific drills per week</p>
          </section>
        )}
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
            <h3>Drill corrections</h3>
            <p>2 coach corrections per month · Record inside a lesson.</p>
          </section>
        )}
      </div>
      <ProgressCalendar
        calendar={calendar}
        activity={activity}
        checklist={
          <WeeklyChecklist
            calendar={calendar}
            plan={plan}
            assigned={extra}
            reports={reports}
          />
        }
      />
    </section>
  );
}
