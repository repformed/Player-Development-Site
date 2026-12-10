import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PrivatePlayer } from "./accounts";
import type { Drill } from "./model";
import { SharedContent } from "./sharedContent";
import { AssetPreview } from "./components";
import { AthleteVideoReview } from "./VideoReview";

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

function LocalRecording() {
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
          onChange={(e) => setClip(e.target.files?.[0] || null)}
        />
      </label>
      {clip && url && (
        <div>
          <video style={{ maxWidth: "100%" }} src={url} controls playsInline />
          <a className="text-button" href={url} download={clip.name}>
            Save clip to device
          </a>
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
  const [elite, setElite] = useState(false);
  const [canSubmit, setCanSubmit] = useState(false);
  const [failed, setFailed] = useState(false);
  const [opened, setOpened] = useState("");
  useEffect(() => {
    let active = true;
    const athlete = player.id;
    async function refresh() {
      try {
        const [report, media, record, submit] = await Promise.all([
          client.rpc("parent_iq_calendar", { athlete }),
          new SharedContent(client).packageIQ(athlete),
          client.rpc("athlete_has_recording", { athlete }),
          client.rpc("can_submit_athlete_video", { target_profile: athlete }),
        ]);
        if (report.error || !report.data) throw Error();
        if (active) {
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
  }, [client, player.id]);
  if (failed) return <p role="alert">Progress could not be loaded.</p>;
  if (!calendar) return <p role="status">Loading progress…</p>;
  const weeks = Array.from(
    new Set([
      ...calendar.lessons.map((row) => Math.ceil(row.n / 2)),
      calendar.week,
    ]),
  ).sort((a, b) => b - a);
  return (
    <section className="panel member-panel">
      <h2>Weekly progress</h2>
      <p>Currently on Week {calendar.week}</p>
      {weeks.map((w) => (
        <section key={w} aria-label={"Week " + w}>
          <h3>
            Week {w} · {weekDates(calendar.monday, w)}
          </h3>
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
                <article
                  key={row.id}
                  style={{ borderTop: "1px solid #555", padding: "1rem 0" }}
                >
                  {drill ? (
                    <button
                      className="button secondary"
                      aria-expanded={opened === row.id}
                      onClick={() => setOpened(opened === row.id ? "" : row.id)}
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
                            <LocalRecording />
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
    </section>
  );
}
