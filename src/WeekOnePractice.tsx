import { PracticePreview } from "./practicePreview";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface WeekOneItem {
  item: string;
  title: string;
  kind: "Movement workout" | "Position drill" | "Sample recording";
  finished_at: string | null;
}

type WeekOnePracticeProps = {
  client: SupabaseClient;
  athlete: string;
  recordingOnly?: boolean;
  onSaved?: () => void;
};

export function WeekOnePractice(props: WeekOnePracticeProps) {
  const { client, athlete } = props;
  const [scope, setScope] = useState(() => ({ client, athlete, generation: 0 }));
  if (scope.client !== client || scope.athlete !== athlete) {
    setScope({ client, athlete, generation: scope.generation + 1 });
  }
  return <WeekOnePracticeForScope key={scope.generation} {...props} />;
}

function WeekOnePracticeForScope({
  client,
  athlete,
  recordingOnly = false,
  onSaved,
}: WeekOnePracticeProps) {
  const previewOnly = useContext(PracticePreview);
  const [items, setItems] = useState<WeekOneItem[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    void client
      .rpc("showcase_week_one", { athlete })
      .then(({ data, error }) => {
        if (active && !error) setItems(data || []);
      });
    return () => {
      active = false;
    };
  }, [client, athlete]);
  async function finish(row: WeekOneItem, file?: File) {
    if (previewOnly) return;
    setBusy(true);
    setError("");
    try {
      let sample: string | null = null;
      if (file) {
        if (file.size > 48000)
          throw Error("Choose the supplied practice clip.");
        sample = btoa(
          String.fromCharCode(...new Uint8Array(await file.arrayBuffer())),
        );
      }
      if (!mounted.current) return;
      const { error } = await client.rpc("complete_showcase_week_one", {
        athlete,
        activity: row.item,
        sample,
      });
      if (!mounted.current) return;
      if (error)
        throw Error(
          file
            ? "Choose the supplied practice clip and try again."
            : "Could not save this activity.",
        );
      setItems((old) =>
        old.map((i) =>
          i.item === row.item
            ? { ...i, finished_at: new Date().toISOString() }
            : i,
        ),
      );
      onSaved?.();
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  const rows = items.filter(
    (i) => (i.kind === "Sample recording") === recordingOnly,
  );
  if (!rows.length) return null;
  if (previewOnly && recordingOnly) return <p>Recordings are unavailable in practice preview.</p>;
  return (
    <section
      className="iq-lessons"
      aria-label={recordingOnly ? "Practice upload" : "Week 1 practice"}
    >
      {previewOnly && <p>Preview only. You can watch these drills, but completion is not saved.</p>}
      {["Movement workout", "Position drill", "Sample recording"].map(
        (kind) => {
          const group = rows.filter((row) => row.kind === kind);
          if (!group.length) return null;
          return (
            <div key={kind}>
              {!recordingOnly && (
                <h3>
                  {kind === "Movement workout"
                    ? "Fundamental movement"
                    : "Position drills"}{" "}
                  · Week 1
                </h3>
              )}
              {group.map((row) =>
                row.kind === "Sample recording" ? (
                  <div key={row.item}>
                    <p>
                      Try a recording upload using the supplied receiver clip.
                    </p>
                    <a
                      href="/week-one/receiver-out.mp4"
                      download="receiver-out.mp4"
                    >
                      Download practice clip
                    </a>
                    <label>
                      Upload practice clip{" "}
                      <input
                        type="file"
                        accept="video/mp4"
                        disabled={busy}
                        onChange={(e) => {
                          const file = e.currentTarget.files?.[0];
                          e.currentTarget.value = "";
                          if (file) void finish(row, file);
                        }}
                      />
                    </label>
                    {row.finished_at && (
                      <p role="status">Practice clip received.</p>
                    )}
                  </div>
                ) : (
                  <details key={row.item}>
                    <summary>
                      {row.title} · {row.finished_at ? "Completed" : row.kind}
                    </summary>
                    <video
                      src={"/week-one/" + row.item + ".mp4"}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={row.title}
                    />
                    {!previewOnly && !row.finished_at && (
                      <button
                        className="button"
                        disabled={busy}
                        onClick={() => void finish(row)}
                      >
                        Mark complete
                      </button>
                    )}
                  </details>
                ),
              )}
            </div>
          );
        },
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
