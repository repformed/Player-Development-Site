import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export function FamilyPracticeClip({
  client,
  athlete,
  lesson,
  onSaved,
}: {
  client: SupabaseClient;
  athlete: string;
  lesson: string;
  onSaved: () => void;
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
  const [videos, setVideos] = useState<{ name: string; url: string }[]>([]);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const storage = client.storage.from("family-practice-clips");
      const { data, error } = await storage.list(folder, {
        sortBy: { column: "created_at", order: "desc" },
      });
      if (error) throw error;
      if (!data.length) {
        if (active) setVideos([]);
        return;
      }
      const signed = await storage.createSignedUrls(
        data.map((entry) => folder + "/" + entry.name),
        3600,
      );
      if (signed.error) throw signed.error;
      if (active)
        setVideos(
          signed.data.flatMap((entry, i) =>
            entry.signedUrl
              ? [{ name: data[i].name, url: entry.signedUrl }]
              : [],
          ),
        );
    }
    void load().catch(() => {
      if (active) setMessage("Saved recordings could not be loaded.");
    });
    return () => {
      active = false;
    };
  }, [client, folder, revision]);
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
  return (
    <section aria-label="Family recording">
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
            setSelection({ file, id: crypto.randomUUID(), uploaded: false });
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
      {message && <p role="status">{message}</p>}
      {videos.map((v, i) => (
        <details key={v.name}>
          <summary>Saved recording {videos.length - i}</summary>
          <video
            controls
            playsInline
            preload="none"
            style={{ maxWidth: "100%" }}
            src={v.url}
          />
        </details>
      ))}
    </section>
  );
}
