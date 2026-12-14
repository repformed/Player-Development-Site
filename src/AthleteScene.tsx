import { useEffect, useRef, useState } from "react";
import { useMotion } from "./motion";
export function AthleteScene({ paused = false }: { paused?: boolean }) {
  const { enabled } = useMotion();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false),
    [playing, setPlaying] = useState(false);
  const [posterReady, setPosterReady] = useState(false);
  useEffect(() => {
    const element = video.current;
    if (!element || !enabled || failed || !posterReady) return;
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
  }, [enabled, failed, paused, posterReady]);
  const media = `${import.meta.env.BASE_URL}media/`;
  return (
    <figure className="real-athlete-scene">
      <div className="training-film">
        <picture>
          <source
            media="(max-width: 700px)"
            srcSet={`${import.meta.env.BASE_URL}assets/repformed-hero-480.webp 480w, ${import.meta.env.BASE_URL}assets/repformed-hero-960.webp 960w`}
            sizes="100vw"
          />
          <img
            className="training-poster"
            src={`${media}training-poster.jpg`}
            alt="Licensed stock image of an adult athlete preparing for practice on an outdoor track."
            width={1080}
            height={1350}
            fetchPriority="high"
            onLoad={() => setPosterReady(true)}
            onError={() => setPosterReady(true)}
          />
        </picture>
        {enabled && !failed && posterReady && (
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
            <source src={`${media}training-loop.mp4`} type="video/mp4" />
            <source src={`${media}training-loop.webm`} type="video/webm" />
          </video>
        )}
        <div className="training-film-shade" aria-hidden="true" />
      </div>
    </figure>
  );
}
