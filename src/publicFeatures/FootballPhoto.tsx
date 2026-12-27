import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from "react";

type FootballPhotoProps = Pick<
  ComponentPropsWithoutRef<"img">,
  "className" | "fetchPriority" | "loading" | "width" | "height"
> & {
  photo: "family" | "solo";
  alt: string;
};

// Keep the original licensed, precached JPEG for offline visits and browsers
// that cannot fetch or decode the lighter version. Use the same solo resource
// in the hero and card so a first visit only transfers one copy.
export function FootballPhoto({ photo, alt, ...props }: FootballPhotoProps) {
  const [fallback, setFallback] = useState(false);
  // Native lazy loading may fetch several screens ahead even on a cold visit.
  const image = useRef<HTMLImageElement>(null);
  const [nearby, setNearby] = useState(() =>
    photo !== "family" || !("IntersectionObserver" in window)
  );
  useEffect(() => {
    if (nearby || !image.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setNearby(true);
        observer.disconnect();
      }
    }, { rootMargin: "320px 0px" });
    observer.observe(image.current);
    return () => observer.disconnect();
  }, [nearby]);
  const base = import.meta.env.BASE_URL;
  return (
    <img
      ref={image}
      fetchPriority="low"
      {...props}
      alt={alt}
      srcSet={!nearby || fallback ? undefined : `${base}assets/${photo}-football.webp`}
      src={nearby ? `${base}media/${photo}-football.jpg` : undefined}
      onError={fallback ? undefined : () => setFallback(true)}
    />
  );
}
