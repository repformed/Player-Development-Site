import { assignedClips, clipUrl, unitOf, type Playback } from "./videoSlots";
import { walkthroughs } from "./sharedCurriculum";
import { useContext, useEffect, useState, useRef } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PracticePreview } from "./practicePreview";
import { withProgressDeadline } from "./progressDeadline";
import "./practiceLibrary.css";
type Card = {
  wk: number;
  session_no: number;
  track: string;
  title: string;
  steps: string;
  checkpoint: string;
  can_sign: boolean;
  signed_at: string | null;
};
type Props = {
  client: SupabaseClient;
  athlete: string;
  onSaved?: () => void;
  refresh: number;
};
function key(c: Card) {
  return [c.wk, c.session_no, c.track].join("/");
}
// Private coach-review assets only. Never resolve these paths on public hosts.
const reviewTracks: Record<string, number> = {
  "Tight end": 1,
  "Cornerback": 2,
  "Safety": 3,
  "Kicker": 4,
  "Punter": 5,
  "Long snapper": 6,
  "Skill movement": 8,
  "Line movement": 9,
  "Quarterback": 10,
  "Wide receiver": 11,
  "Running back": 12,
  "Offensive line": 13,
  "Defensive line": 14,
  "Linebacker": 15,
};

function reviewClip(card: Card) {
  if (
    typeof window === "undefined" ||
    window.location.origin !== "https://repformed-v2-stage-20261216.pages.dev"
  )
    return null;
  const track = reviewTracks[card.track] ?? -1;
  const week = card.wk;
  if (track < 0 || !Number.isInteger(week) || week < 1 || week > 24)
    return null;
  const index = track * 12 + ((week - 1) % 12);
  return `/practice-review/clips/${String(index).padStart(3, "0")}.mp4`;
}

function PrivateClip({ client, path }: { client: SupabaseClient; path: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  return url ? (
    <video controls playsInline preload="metadata" style={{maxWidth:"100%"}} src={url}
      onError={() => { setFailed(true); setUrl(""); }} />
  ) : (
    <button type="button" className="button secondary" onClick={async () => {
      try { setUrl(await clipUrl(client, path)); } catch { setFailed(true); }
    }}>{failed ? "Retry demonstration" : "Watch demonstration"}</button>
  );
}
function ReviewDiagram({ card }: { card: Card }) {
  const src = reviewClip(card);
  const [failed, setFailed] = useState(false);
  const [captionError, setCaptionError] = useState(false);
  if (!src) return null;
  return (
    <div>
      {!failed && (
        <video
          controls
          playsInline
          preload="none"
          aria-label={card.title + " coaching diagram"}
          style={{
            display: "block",
            width: "100%",
            aspectRatio: "16/9",
            background: "#10263a",
            borderRadius: 8,
          }}
          src={src}
          onError={(event) => {
            if (event.target === event.currentTarget) setFailed(true);
          }}
          onPlay={(event) => {
            const player = event.currentTarget;
            player
              .closest(".practice-library")
              ?.querySelectorAll("video")
              .forEach((other) => {
                if (other !== player) other.pause();
              });
          }}
        >
          <track
            kind="captions"
            label="English"
            srcLang="en"
            src={src.replace("/clips/", "/captions/").replace(/\.mp4$/, ".vtt")}
            default
            onError={(event) => {
              event.stopPropagation();
              setCaptionError(true);
            }}
          />
        </video>
      )}
      {failed ? (
        <p role="status">
          Diagram unavailable. Follow the written steps or use the link below.
        </p>
      ) : (
        captionError && (
          <p role="status">
            Captions unavailable. The written steps are above the video.
          </p>
        )
      )}
      <p>
        <a href={src} target="_blank" rel="noopener noreferrer">
          Watch the {card.title} diagram (opens in a new tab)
        </a>
        <br />
        <small>
          Coach review only. The clip shows the base drill. Follow this
          session’s written steps for the variation.
        </small>
      </p>
    </div>
  );
}

export function PracticeLibrary(props: Props) {
  const { client, athlete, refresh } = props;
  const [scope, setScope] = useState({
    client,
    athlete,
    refresh,
    generation: 0,
  });
  if (
    scope.client !== client ||
    scope.athlete !== athlete ||
    scope.refresh !== refresh
  )
    setScope({ client, athlete, refresh, generation: scope.generation + 1 });
  return <LibraryForProfile key={scope.generation} {...props} />;
}
function LibraryForProfile({ client, athlete, refresh, onSaved }: Props) {
  const preview = useContext(PracticePreview);
  const [clipError, setClipError] = useState(false);
  const [clips, setClips] = useState<Playback[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [week, setWeek] = useState(0);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    let current = true;
    const controller = new AbortController();

    async function read() {
      try {
        const { data, error } = await withProgressDeadline(
          controller,
          client
            .rpc("fictional_practice_cards", { target: athlete })
            .abortSignal(controller.signal),
        );
        if (!current) return;
        if (error) throw error;
        if (!Array.isArray(data) || !data.length) return;
        setCards(data);
        setWeek(data[0].wk);

      } catch {
        if (current) setFailed(true);
      }
    }
    void read();
    return () => {
      current = false;
      controller.abort();
      active.current?.abort();
      active.current = null;
    };
  }, [athlete, client, retry, refresh]);
  const [clipRetry, setClipRetry] = useState(0);
  const hasCards = cards.length > 0;
  useEffect(() => {
    if (!hasCards) return;
    let current = true;
    const controller = new AbortController();
    withProgressDeadline(controller, assignedClips(client, athlete, controller.signal))
      .then(assigned => {
        if (current) setClips(assigned);
      })
      .catch(() => {
        if (current) setClipError(true);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [athlete, client, clipRetry, hasCards]);
  async function sign(card: Card) {
    if (active.current || preview || !card.can_sign || card.signed_at) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await withProgressDeadline(
        controller,
        client
          .rpc("fictional_practice_sign", {
            target: athlete,
            chosen_track: card.track,
            chosen_week: card.wk,
            chosen_session: card.session_no,
          })
          .abortSignal(controller.signal),
      );
      if (active.current !== controller) return;
      if (error || data !== true) throw Error();
      setCards((prev) =>
        prev.map((c) =>
          key(c) === key(card)
            ? { ...c, signed_at: new Date().toISOString() }
            : c,
        ),
      );
      onSaved?.();
      setNotice(card.title + " saved for week " + card.wk + ".");
    } catch {
      if (active.current === controller)
        setNotice(
          "Could not confirm the save. Try again. A repeat won’t count twice.",
        );
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  if (failed)
    return (
      <p aria-live="polite">
        Practice cards unavailable.{" "}
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            setFailed(false);
            setRetry((v) => v + 1);
          }}
        >
          Retry practice cards
        </button>
      </p>
    );
  if (!cards.length) return null;
  const list = cards.filter((c) => c.wk === week);
  const weeks = Array.from(new Set(cards.map((c) => c.wk)));
  return (
    <section className="practice-library" aria-label="Weekly practice cards">
      <header>
        <div>
          <small>FIELD PRACTICE</small>
          <h3>Week {week} of 24</h3>
        </div>
        {weeks.length > 1 && (
          <label>
            Available weeks
            <select
              value={week}
              disabled={busy}
              onChange={(e) => {
                setWeek(Number(e.target.value));
                setNotice("");
              }}
            >
              {weeks.map((n) => (
                <option key={n} value={n}>
                  Week {n}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      <p>
        {list.filter((c) => c.signed_at).length} of {list.length} confirmed by a
        parent
      </p>
      <p>
        Start by pointing or drawing. For a walkthrough, use a clear, level space, flat markers and a soft ball when needed. Walk
        each action without contact. Stop if anything hurts. Use a second day
        for session B.
      </p>
      {clipError && <p role="status">
        Videos could not load. You can still use the written steps.{" "}
        <button type="button" className="button secondary" onClick={() => {
          setClipError(false);
          setClipRetry(v => v + 1);
        }}>Retry videos</button>
      </p>}
      {list.map((c) => (
        <details
          key={key(c)}
          onToggle={(event) => {
            const panel = event.currentTarget;
            if (!panel.open) panel.querySelector("video")?.pause();
          }}
        >
          <summary>
            <span>
              {c.session_no === 1 ? "A" : "B"} · {c.track}
              {c.signed_at ? " · Complete" : ""}
            </span>
            <strong>{c.title}</strong>
          </summary>
          {walkthroughs[c.track] && (
            <p><strong>Try it on paper</strong> · {walkthroughs[c.track]}</p>
          )}
          <p><strong>Walk it through</strong> · {c.steps}</p>
          {(() => {
            const clip = clips.find(x => x.track === c.track && x.unit === unitOf(c.wk));
            return clip ? <PrivateClip key={clip.object_path} client={client} path={clip.object_path} /> : <ReviewDiagram card={c} />;
          })()}
          <p>
            <b>Check your rep</b> · {c.checkpoint}.
          </p>
          <p>
            {week <= 12
              ? "Try one slow walkthrough, then repeat twice if balanced."
              : "Take a full reset between two turns. Explain the cue before the second turn."}
          </p>
          {!preview && c.can_sign && !c.signed_at && (
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => void sign(c)}
            >
              Confirm {c.session_no === 1 ? "A" : "B"} · {c.title}
            </button>
          )}
        </details>
      ))}
      <p aria-live="polite">{notice}</p>
    </section>
  );
}
