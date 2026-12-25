import { useEffect, useRef, useState, type RefObject } from "react";
import { readLessonText, readingPlan, type Cue } from "./lessonCaptions";

// Use the already-authorized lesson only. No separate transcript URL,
// persistent cache or list of future quiz responses.
async function embedded(video: HTMLVideoElement, signal: AbortSignal) {
  for (const track of Array.from(video.textTracks)) {
    if (!["subtitles", "captions"].includes(track.kind) || !track.cues?.length)
      continue;
    const lines = Array.from(track.cues)
      .map((cue) => ({
        start: cue.startTime,
        end: cue.endTime,
        text:
          "text" in cue && typeof cue.text === "string"
            ? cue.text.replace(/\s+/g, " ").trim()
            : "",
      }))
      .filter((cue) => cue.text);
    if (lines.length && lines.at(-1)!.end >= video.duration - 5) return lines;
  }
  const url = new URL(video.currentSrc || video.src);
  if (
    url.protocol !== "blob:" &&
    !(
      url.protocol === "https:" &&
      url.hostname.endsWith(".supabase.co") &&
      (url.pathname.startsWith("/storage/v1/object/sign/training-media/") ||
        url.pathname.startsWith("/storage/v1/object/sign/course-video-slots/"))
    )
  )
    throw Error("unsupported source");
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    cache: "no-store",
  });
  if (!response.ok || !response.body) throw Error("media");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 50 * 1024 * 1024) {
      await reader.cancel();
      throw Error("size");
    }
    chunks.push(value);
  }
  return readLessonText(await new Blob(chunks).arrayBuffer());
}

function setRate(video: HTMLVideoElement, rate: number) {
  video.playbackRate = rate;
}

function replayAt(video: HTMLVideoElement, start: number) {
  video.currentTime = Math.min(video.currentTime, start);
  void video.play().catch(() => video.focus());
}

export function LessonReader({
  player,
}: {
  player: RefObject<HTMLVideoElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [plan, setPlan] = useState<{ rate: number; cues: Cue[] } | null>(null);
  const [index, setIndex] = useState(-1);
  const [ended, setEnded] = useState(false);
  const [paused, setPaused] = useState(true);
  const [speed, setSpeed] = useState(1);
  const pending = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      pending.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const v = player.current;
    if (!open || !plan || !v) return;
    const original = v.playbackRate;
    setRate(v, plan.rate);
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      const at = v.currentTime;
      setIndex(plan.cues.findIndex((c) => c.start <= at && at < c.end));
      setPaused(v.paused);
      setEnded(v.ended);
      setSpeed(v.playbackRate);
      if (!v.paused && !v.ended) frame = requestAnimationFrame(sync);
    };
    const events = [
      "timeupdate",
      "seeked",
      "play",
      "pause",
      "ratechange",
      "ended",
    ];
    events.forEach((e) => v.addEventListener(e, sync));
    sync();
    return () => {
      cancelAnimationFrame(frame);
      events.forEach((e) => v.removeEventListener(e, sync));
      if (Math.abs(v.playbackRate - plan.rate) < 0.001) setRate(v, original);
    };
  }, [player, open, plan]);
  async function toggle() {
    if (open) {
      pending.current?.abort();
      setOpen(false);
      return;
    }
    setOpen(true);
    setFailed(false);
    if (plan) return;
    const v = player.current;
    if (!v) {
      setFailed(true);
      return;
    }
    const ctl = new AbortController();
    pending.current = ctl;
    const timer = window.setTimeout(() => {
      if (pending.current === ctl) {
        ctl.abort();
        setFailed(true);
      }
    }, 20000);
    try {
      const lines = await embedded(v, ctl.signal);
      if (ctl.signal.aborted) return;
      const duration = Number.isFinite(v.duration)
        ? v.duration
        : lines.at(-1)?.end;
      const next = duration && readingPlan(lines, duration);
      if (!next) throw Error("timing");
      setPlan(next);
    } catch {
      if (!ctl.signal.aborted) setFailed(true);
    } finally {
      window.clearTimeout(timer);
      if (pending.current === ctl) pending.current = null;
    }
  }
  function replay(c: Cue) {
    const v = player.current;
    if (!v) return;
    replayAt(v, c.start);
  }
  const line = plan?.cues[index];
  return (
    <div className="lesson-reader">
      <button
        type="button"
        className="text-button"
        aria-expanded={open}
        onClick={() => void toggle()}
      >
        {open ? "Close read-along" : "Read along"}
      </button>
      {open &&
        (failed ? (
          <p role="status">
            Read-along unavailable. You can still use the video controls.
            Refresh the lesson to retry.
          </p>
        ) : !plan ? (
          <p role="status">Loading the lesson text…</p>
        ) : (
          <>
            <div className="reader-line" aria-live="off" dir="auto">
              {line?.text ||
                (ended
                  ? "End of lesson"
                  : paused
                    ? "Press play to follow the lesson."
                    : "Pause and think…")}
            </div>
            <div className="reader-actions">
              <span>{Number(speed.toFixed(2))}× speed</span>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  const v = player.current;
                  if (v?.paused) void v.play().catch(() => v.focus());
                  else v?.pause();
                }}
              >
                {paused ? "Play lesson" : "Pause to read"}
              </button>
              {line && (
                <button
                  className="text-button"
                  type="button"
                  onClick={() => replay(line)}
                >
                  Replay line
                </button>
              )}
            </div>
          </>
        ))}
    </div>
  );
}
