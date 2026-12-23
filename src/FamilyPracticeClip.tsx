import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export function FamilyPracticeClip({
  client,
  athlete,
  lesson,
  onSaved,
  manageOnly = false,
}: {
  client: SupabaseClient;
  athlete: string;
  lesson: string;
  onSaved: () => void;
  manageOnly?: boolean;
}) {
  const bucket = client.storage.from("family-practice-clips");
  const folder = athlete + "/" + lesson;
  const [selection, setSelection] = useState<{
    file: File;
    id: string;
    uploaded: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [videos, setVideos] = useState<string[]>([]);
  const [confirming, setConfirming] = useState("");
  const [playing, setPlaying] = useState<{ name: string; url: string } | null>(
    null,
  );
  const staging =
    window.location.origin === "https://repformed-v2-stage-20261216.pages.dev";
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const storage = client.storage.from("family-practice-clips");
      const { data, error } = await storage.list(folder, {
        sortBy: { column: "created_at", order: "desc" },
      });
      if (error) throw error;
      if (active)
        setVideos(
          data
            .map((entry) => entry.name)
            .filter((name) => /^[0-9a-f-]{36}$/.test(name)),
        );
    }
    void load().catch(() => {
      if (active) setMessage("Saved recordings could not be loaded.");
    });
    return () => {
      active = false;
    };
  }, [client, folder, revision]);
  async function watch(name: string) {
    if (busy || !videos.includes(name)) return;
    setBusy(true);
    setMessage("");
    setConfirming("");
    setPlaying(null);
    try {
      const { data, error } = await bucket.createSignedUrl(
        folder + "/" + name,
        60,
      );
      if (error || !data.signedUrl) throw Error();
      setPlaying({ name, url: data.signedUrl });
    } catch {
      setMessage(
        "Could not open the recording. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove(name: string) {
    if (!staging || busy || confirming !== name || !videos.includes(name))
      return;
    const path = folder + "/" + name;
    setBusy(true);
    setMessage("");
    setPlaying(null);
    try {
      const { data, error } = await bucket.remove([path]);
      if (error || !data?.some((item) => item.name === path)) throw Error();
      setVideos((items) => items.filter((v) => v !== name));
      setConfirming("");
      setMessage(
        "Family recording deleted. The practice entry stays on your calendar.",
      );
      setRevision((v) => v + 1);
      onSaved();
    } catch {
      setMessage(
        "Deletion wasn’t confirmed. Refresh the list before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!selection || busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!selection.uploaded) {
        const result = await bucket.upload(
          folder + "/" + selection.id,
          selection.file,
          { contentType: selection.file.type },
        );
        if (result.error && String(result.error.statusCode) !== "409")
          throw result.error;
        setSelection({ ...selection, uploaded: true });
      }
      const { error } = await client.rpc("finish_family_practice_clip", {
        athlete,
        lesson,
        recording: selection.id,
      });
      if (error) throw error;
      setSelection(null);
      setRevision((v) => v + 1);
      setMessage("Recording saved to this lesson and your calendar.");
      onSaved();
    } catch {
      setMessage("Could not finish saving. Select Save recording to retry.");
    } finally {
      setBusy(false);
    }
  }
  if (manageOnly && !videos.length && !message) return null;
  return (
    <section aria-label="Family recording">
      {manageOnly ? (
        <h4>Private family recordings</h4>
      ) : (
        <>
          <p>Save a private family practice video with this lesson.</p>
          <label>
            Choose or record a video{" "}
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (
                  file.size > 50 * 1024 * 1024 ||
                  !["video/mp4", "video/webm", "video/quicktime"].includes(
                    file.type,
                  )
                ) {
                  setSelection(null);
                  setMessage("Choose an MP4, WebM or MOV under 50 MB.");
                  return;
                }
                setSelection({
                  file,
                  id: crypto.randomUUID(),
                  uploaded: false,
                });
                setMessage("");
              }}
            />
          </label>
          {selection && (
            <>
              <p>{selection.file.name}</p>
              <button
                className="button"
                disabled={busy}
                onClick={() => void save()}
              >
                {busy ? "Saving…" : "Save recording"}
              </button>
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
      {staging && (
        <p>
          Adult test clips only. Playback is available for up to 30 days. A
          parent can delete a saved family clip here.
        </p>
      )}
      {videos.map((name, i) => (
        <details
          key={name}
          onToggle={(e) => {
            if (!e.currentTarget.open) {
              setPlaying((v) => (v?.name === name ? null : v));
              setConfirming((v) => (v === name ? "" : v));
            }
          }}
        >
          <summary>Saved recording {videos.length - i}</summary>
          <div className="actions">
            <button
              type="button"
              className="button secondary"
              disabled={busy}
              onClick={() => void watch(name)}
            >
              {playing?.name === name ? "Refresh video" : "Open recording"}
            </button>
            {staging && confirming !== name && (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setConfirming(name);
                  setMessage("");
                }}
              >
                Delete recording
              </button>
            )}
          </div>
          {playing?.name === name && (
            <video
              key={playing.url}
              controls
              playsInline
              preload="metadata"
              style={{ maxWidth: "100%" }}
              src={playing.url}
              onError={() => {
                setPlaying(null);
                setMessage(
                  "Playback stopped. Open the recording again for a fresh link.",
                );
              }}
            />
          )}
          {staging && confirming === name && (
            <div>
              <p>
                Delete this saved family recording permanently? This keeps the
                calendar entry and any separate coach review.
              </p>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => setConfirming("")}
              >
                Keep recording
              </button>
              <button
                type="button"
                className="button"
                disabled={busy}
                onClick={() => void remove(name)}
              >
                Permanently delete recording
              </button>
            </div>
          )}
        </details>
      ))}
      {staging && (
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => {
            setConfirming("");
            setPlaying(null);
            setMessage("");
            setRevision((v) => v + 1);
          }}
        >
          Refresh recordings
        </button>
      )}
    </section>
  );
}
