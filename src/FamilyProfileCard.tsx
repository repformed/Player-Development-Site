import { useEffect, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PrivatePlayer } from "./accounts";

async function thumbnail(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Choose a JPG, PNG or WebP under 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw Error("Photo could not be processed.");
    context.fillStyle = "#222320";
    context.fillRect(0, 0, 256, 256);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    bitmap.close();
  }
}

export function FamilyProfileCard({
  expanded,
  player,
  client,
  parent,
  children,
}: {
  expanded: boolean;
  player: PrivatePlayer;
  client: SupabaseClient;
  parent: boolean;
  children: ReactNode;
}) {
  const [photo, setPhoto] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    if (parent)
      void client
        .from("family_profile_photos")
        .select("thumbnail")
        .eq("profile_id", player.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (active) {
            setPhoto(data?.thumbnail || "");
            setReady(true);
            if (error) setMessage("Could not load the profile photo.");
          }
        });
    return () => {
      active = false;
    };
  }, [client, parent, player.id]);
  async function save(file: File | null) {
    setBusy(true);
    setMessage("");
    try {
      const image = file ? await thumbnail(file) : "";
      const table = client.from("family_profile_photos");
      const { error } = image
        ? await table.upsert({ profile_id: player.id, thumbnail: image })
        : await table.delete().eq("profile_id", player.id);
      if (error) throw Error("Could not save the change. Please try again.");
      setPhoto(image);
      setMessage(image ? "Photo saved." : "Photo removed.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to read that image.");
    } finally {
      setBusy(false);
    }
  }
  if (!expanded) return (
    <details className="family-control-row" name="family-athlete">
      <summary>
        <span className="family-control-initial" aria-hidden="true">
          {photo ? (
            <img src={photo} alt="" />
          ) : (
            player.nickname.slice(0, 1).toUpperCase()
          )}
        </span>
        <strong>{player.nickname}</strong>
      </summary>
      <div className="family-control-body"><a className="button secondary" href={"?athleteProfile="+encodeURIComponent(player.id)+"#profiles"} aria-label={"Open "+player.nickname+" profile"}>Open profile</a></div>
    </details>
  );
  return (
      <section className="panel private-player family-profile-content">
        {photo && <img className="family-detail-photo" src={photo} alt={player.nickname}/>}
        {parent && (
          <div className="family-photo-actions">
            <label className="button secondary">
              {photo ? "Change photo" : "Add photo"}
              <input
                aria-label={"Choose photo for " + player.nickname}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={!ready || busy}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (file) void save(file);
                }}
              />
            </label>
            {photo && (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => void save(null)}
              >
                Remove photo
              </button>
            )}
            <small role="status">{busy ? "Saving…" : message}</small>
          </div>
        )}
        {children}
      </section>
  );
}
