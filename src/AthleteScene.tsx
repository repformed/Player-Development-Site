import { FootballPhoto } from "./publicFeatures/FootballPhoto";
import { useEffect, useRef, useState } from "react";
import { useMotion } from "./motion";
export function AthleteScene({ paused = false }: { paused?: boolean }) {
  const { enabled } = useMotion();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false),
    [playing, setPlaying] = useState(false);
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
      void element.play().catch(() => {
        if (!stopped) setPlaying(false);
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
    update();
    return () => {
      stopped = true;
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
      element.removeEventListener("canplay", update);
      element.pause();
    };
  }, [enabled, failed, paused]);
  const media = `${import.meta.env.BASE_URL}media/`;
  return (
    <figure className="real-athlete-scene">
      <div className="training-film">
        <FootballPhoto
          className="training-poster"
          photo="solo"
          alt="Licensed stock image of an adult football player running with the ball."
          fetchPriority="high"
        />
        {enabled && !failed && (
          <video
            ref={video}
            className={`hero-training-video ${playing ? "is-playing" : ""}`}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            controls={false}
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            onPlaying={() => setPlaying(true)}
            onError={(event) => {
              if (event.currentTarget.error) setFailed(true);
            }}
          >
            {/* Both cuts are 1080×1350 at 24 fps. Prefer the smaller VP9 file. */}
            <source src={`${media}training-loop.webm`} type='video/webm; codecs="vp9"' />
            <source src={`${media}training-loop.mp4`} type="video/mp4" />
          </video>
        )}
        <div className="training-film-shade" aria-hidden="true" />
      </div>
    </figure>
  );
}
