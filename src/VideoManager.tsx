import { withProgressDeadline } from "./progressDeadline";
import { useEffect, useState, useRef } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  changeVideo,
  clipUrl,
  slotCount,
  validCatalog,
  videoIssue,
  videoTracks,
  type Slot,
} from "./videoSlots";
type Props = { client: SupabaseClient; owner: string };
export function VideoSlots(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <section className="panel slot-manager">
      <button
        type="button"
        className="button secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Manage training videos
      </button>
      {open && <Editor {...props} />}
    </section>
  );
}
function Editor({ client, owner }: Props) {
  const [catalog, setCatalog] = useState<Slot[]>([]);
  const [track, setTrack] = useState("Football IQ");
  const [unit, setUnit] = useState(1);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState("");
  const [ready, setReady] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const choices = catalog.filter((x) => x.track === track);
  const slot = choices.find((x) => x.unit === unit);
  useEffect(() => {
    const ctl = new AbortController();
    let current = true;
    async function load() {
      try {
        const { data, error } = await withProgressDeadline(ctl, client
          .rpc("fictional_video_catalog")
          .abortSignal(ctl.signal));
        if (ctl.signal.aborted) return;
        if (error || !Array.isArray(data) || !validCatalog(data)) throw Error();
        setCatalog(data);
      } catch {
        if (current) {
          setCatalog([]);
          setError("Could not load every video slot. Refresh the catalog.");
        }
      } finally {
        if (current) setLoading(false);
      }
    }
    void load();
    return () => { current = false; ctl.abort(); };
  }, [client, reload]);
  useEffect(() => {
    if (url.startsWith("blob:")) return () => URL.revokeObjectURL(url);
  }, [url]);
  function clear() {
    setReady(false);
    setConfirmed(false);
    setFile(undefined);
    setUrl("");
    setError("");
    setNotice("");
    if (input.current) input.current.value = "";
  }
  function refresh() {
    clear();
    setLoading(true);
    setReload((x) => x + 1);
  }
  async function save(op: "publish" | "restore" | "remove") {
    if (
      !slot ||
      lock.current ||
      !confirmed ||
      (op === "publish" && (!file || !ready))
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await changeVideo(client, owner, slot, op, file);
      refresh();
      setNotice(
        slot.title +
          " · " +
          (op === "publish"
            ? "Video assigned on staging."
            : op === "remove"
              ? "Assignment removed."
              : "Previous video restored."),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh and try again.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <div>
      <p>
        Private staging · {catalog.filter((s) => s.object_path).length} of{" "}
        {slotCount} custom videos assigned. Existing IQ lessons and practice
        instructions stay in place until you add a video.
      </p>
      <button
        type="button"
        className="text-button"
        onClick={refresh}
        disabled={loading || busy}
      >
        Refresh catalog
      </button>
      {loading ? (
        <p role="status">Loading video slots…</p>
      ) : (
        slot && (
          <fieldset
            disabled={busy}
            style={{ minWidth: 0, border: 0, padding: 0 }}
          >
            <label>
              Training library
              <select
                value={track}
                onChange={(e) => {
                  clear();
                  setUnit(1);
                  setTrack(e.target.value);
                }}
              >
                {videoTracks.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Lesson or drill
              <select
                value={unit}
                onChange={(e) => {
                  clear();
                  setUnit(Number(e.target.value));
                }}
              >
                {choices.map((x) => (
                  <option value={x.unit} key={x.unit}>
                    {x.unit} ·{" "}
                    {x.title.replace(
                      /^Repformed Football IQ.*?Lesson\s*\d+\s*[:|]?\s*/i,
                      "",
                    )}
                    {x.object_path ? " · Assigned" : ""}
                  </option>
                ))}
              </select>
            </label>
            <h3>{slot.title}</h3>
            <p>
              {track === "Football IQ"
                ? "Week " +
                  Math.ceil(unit / 2) +
                  " · The existing quiz and grades stay attached."
                : "Weeks " +
                  unit +
                  " and " +
                  (unit + 12) +
                  " · Both sessions use the same demonstration."}
            </p>
            {slot.object_path && !file && (
              <button
                type="button"
                className="text-button"
                onClick={async () => {
                  setBusy(true);
                  try {
                    setUrl(await clipUrl(client, slot.object_path!));
                  } catch {
                    setError("Refresh to preview this video.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Preview assigned video
              </button>
            )}
            <label>
              {slot.object_path
                ? "Choose replacement"
                : "Choose training video"}{" "}
              · MP4 up to 50 MB
              <input
                ref={input}
                type="file"
                accept="video/mp4,.mp4"
                onChange={(e) => {
                  const next = e.target.files?.[0];
                  clear();
                  if (!next) return;
                  const issue = videoIssue(next);
                  if (issue) setError(issue);
                  else {
                    setFile(next);
                    setUrl(URL.createObjectURL(next));
                  }
                }}
              />
            </label>
            {file && <p>{file.name}</p>}
            {url && (
              <video
                key={url}
                controls
                playsInline
                preload="metadata"
                style={{ maxWidth: "100%", maxHeight: "45vh" }}
                src={url}
                onLoadedMetadata={(e) =>
                  setReady(
                    e.currentTarget.videoWidth > 0 &&
                      Number.isFinite(e.currentTarget.duration) &&
                      e.currentTarget.duration > 0,
                  )
                }
                onError={() => {
                  setReady(false);
                  setError("Preview failed. Choose a playable MP4.");
                }}
              />
            )}
            {(file || slot.object_path || slot.can_restore) && (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                {file
                  ? "I reviewed the video, have permission to use it and checked the selected slot."
                  : "I confirmed the selected slot before changing it."}
              </label>
            )}
            <div className="actions">
              {file ? (
                <>
                  <button
                    className="button"
                    type="button"
                    disabled={!confirmed || !ready}
                    onClick={() => void save("publish")}
                  >
                    {busy ? "Saving…" : "Assign video on staging"}
                  </button>
                  <button type="button" className="text-button" onClick={clear}>
                    Discard selection
                  </button>
                </>
              ) : (
                <>
                  {slot.object_path && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={!confirmed}
                      onClick={() => void save("remove")}
                    >
                      Remove assignment
                    </button>
                  )}
                  {slot.can_restore && (
                    <button
                      className="button secondary"
                      type="button"
                      disabled={!confirmed}
                      onClick={() => void save("restore")}
                    >
                      Restore previous video
                    </button>
                  )}
                </>
              )}
            </div>
          </fieldset>
        )
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
