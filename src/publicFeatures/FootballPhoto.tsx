import { useState, type ComponentPropsWithoutRef } from "react";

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
  const base = import.meta.env.BASE_URL;
  return (
    <img
      {...props}
      alt={alt}
      srcSet={fallback ? undefined : `${base}assets/${photo}-football.webp`}
      src={`${base}media/${photo}-football.jpg`}
      onError={fallback ? undefined : () => setFallback(true)}
    />
  );
}
