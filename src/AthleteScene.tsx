import { FootballPhoto } from "./publicFeatures/FootballPhoto";
import { useEffect, useRef, useState } from "react";
import { useMotion } from "./motion";
export function AthleteScene({ paused = false, waitForPlay = false, onFailure, onBlocked }: {
  paused?: boolean;
  waitForPlay?: boolean;
  onFailure: (failed: boolean) => void;
  onBlocked: (paused: boolean) => void;
}) {
  const { enabled } = useMotion();
  const [posterReady, setPosterReady] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false),
    [playing, setPlaying] = useState(false);
  function unavailable() {
    setFailed(true);
    onFailure(true);
  }
  // Give the existing high-priority still a head start on slow connections.
  // Never hold playback indefinitely if both versions of the poster fail.
  useEffect(() => {
    if (waitForPlay || !enabled || posterReady) return;
    const timeout = window.setTimeout(() => setPosterReady(true), 2500);
    return () => window.clearTimeout(timeout);
  }, [enabled, posterReady, waitForPlay]);
  useEffect(() => {
    const element = video.current;
    if (!element || !enabled || failed) return;
    let visible = true,
      stopped = false;
    element.muted = true;
    const update = () => {
      if (stopped) return;
      if (paused || !visible || document.hidden) {
        element.pause();
        return;
      }
      void element.play().catch((error: unknown) => {
        if (stopped) return;
        setPlaying(false);
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          onBlocked(true);
        }
      });
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              visible = entries[0]?.isIntersecting ?? true;
              update();
            },
            { threshold: 0.05 },
          );
    observer?.observe(element);
    document.addEventListener("visibilitychange", update);
    element.addEventListener("canplay", update);
    element.addEventListener("seeked", update);
    update();
    return () => {
      stopped = true;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
      element.removeEventListener("canplay", update);
      element.removeEventListener("seeked", update);
      element.pause();
    };
  }, [enabled, failed, paused, posterReady, waitForPlay, onBlocked]);
  // Pick one cut for this visit so rotating a phone never restarts the download.
  const [media] = useState(() =>
    `${import.meta.env.BASE_URL}media/${window.matchMedia("(max-width: 640px)").matches ? "phone/" : ""}`,
  );
  return (
    <figure className="real-athlete-scene">
      <div
        className="training-film"
        onLoadCapture={(event) => {
          if (event.target instanceof HTMLImageElement) setPosterReady(true);
        }}
      >
        <FootballPhoto
          className="training-poster"
          photo="solo"
          alt="Licensed stock image of an adult football player running with the ball."
          fetchPriority="high"
        />
        {enabled && !waitForPlay && posterReady && !failed && (
          <video
            ref={video}
            className={`hero-training-video ${playing ? "is-playing" : ""}`}
            autoPlay={!paused}
            muted
            loop
            playsInline
            preload="metadata"
            controls={false}
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            onPlaying={({ currentTarget: clip }) => {
              // WebKit can restart decoding a loop with its clock still at the
              // end. Seek while paused, then let seeked/canplay respect visibility
              // and the visitor's pause setting when resuming.
              if (
                !paused && !clip.paused && !clip.seeking &&
                clip.duration > 0 && clip.currentTime === clip.duration
              ) {
                clip.pause();
                clip.currentTime = 0;
                return;
              }
              setPlaying(true);
            }}
            onError={(event) => {
              if (event.currentTarget.error) unavailable();
            }}
          >
            {/* Both sizes keep the full 4:5 frame at 24 fps. Prefer VP9. */}
            <source src={`${media}training-loop.webm`} type='video/webm; codecs="vp9"' />
            <source src={`${media}training-loop.mp4`} type="video/mp4" onError={unavailable} />
          </video>
        )}
        <div className="training-film-shade" aria-hidden="true" />
      </div>
    </figure>
  );
}
