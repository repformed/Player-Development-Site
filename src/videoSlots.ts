import { withProgressDeadline } from "./progressDeadline";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TRAINING_POSITIONS } from "./model";

export const videoTracks = [
  "Football IQ",
  "Skill movement",
  "Line movement",
  ...TRAINING_POSITIONS,
];
export const slotCount = 48 + 12 * (videoTracks.length - 1);
export const slotBucket = "course-video-slots";
export const slotHost = () =>
  typeof window !== "undefined" &&
  window.location.origin === "https://repformed-v2-stage-20261216.pages.dev";
export type Slot = {
  track: string;
  unit: number;
  title: string;
  revision: number;
  object_path: string | null;
  can_restore: boolean;
};
export type Playback = {
  track: string;
  unit: number;
  object_path: string;
  resource: string | null;
};
export const unitOf = (week: number) => 1 + ((week - 1) % 12);
export function validCatalog(rows: Slot[]) {
  if (rows.length !== slotCount) return false;
  const keys = new Set<string>();
  for (const s of rows) {
    if (
      !videoTracks.includes(s.track) ||
      !Number.isInteger(s.unit) ||
      s.unit < 1 ||
      s.unit > (s.track === "Football IQ" ? 48 : 12) ||
      !s.title ||
      !Number.isInteger(s.revision) ||
      s.revision < 0
    )
      return false;
    keys.add(s.track + "/" + s.unit);
  }
  return keys.size === slotCount;
}
export function videoIssue(file: File) {
  if (file.type !== "video/mp4" || !file.name.toLowerCase().endsWith(".mp4"))
    return "Choose an MP4 video.";
  if (!file.size || file.size > 50 * 1024 * 1024)
    return "Choose a nonempty MP4 up to 50 MB.";
  return "";
}
export async function assignedClips(
  client: SupabaseClient,
  target: string,
  signal?: AbortSignal,
): Promise<Playback[]> {
  if (!slotHost()) return [];
  const query = client.rpc("fictional_video_access", { target });
  const { data, error } = await (signal ? query.abortSignal(signal) : query);
  if (error || !Array.isArray(data))
    throw Error("Video assignments unavailable");
  return data;
}
export async function clipUrl(client: SupabaseClient, path: string, timeout = 12000) {
  const { data, error } = await withProgressDeadline(new AbortController(), client.storage
    .from(slotBucket)
    .createSignedUrl(path, 600), timeout);
  if (error || !data?.signedUrl) throw Error("Video unavailable");
  return data.signedUrl;
}
export async function changeVideo(
  client: SupabaseClient,
  owner: string,
  slot: Slot,
  operation: "publish" | "restore" | "remove",
  file?: File,
) {
  let uploaded: string | null = null;
  if (operation === "publish") {
    if (!file || videoIssue(file)) throw Error("Choose a valid MP4.");
    uploaded = owner + "/" + crypto.randomUUID() + ".mp4";
    const candidate = uploaded;
    const request = client.storage.from(slotBucket)
      .upload(candidate, file, { upsert: false, contentType: "video/mp4" });
    try {
      const { error } = await withProgressDeadline(new AbortController(), request, 120_000);
      if (error) throw Error();
    } catch {
      void abandon(client, candidate);
      void Promise.resolve(request).then(result => {
        if (!result.error) return abandon(client, candidate);
      }).catch(() => undefined);
      throw Error("Upload failed. Your current video is unchanged.");
    }
  }
  try {
    const { data, error } = await withProgressDeadline(new AbortController(), client.rpc("fictional_video_set", {
      chosen_track: slot.track,
      chosen_unit: slot.unit,
      expected_revision: slot.revision,
      operation,
      uploaded,
    }));
    if (!error && data === slot.revision + 1) return;
  } catch {
    // The write may have committed even if the response was lost.
  }
  if (uploaded) await abandon(client, uploaded);
  throw Error("Could not confirm the change. Refresh the catalog before trying again.");
}

export function assignedLessons<T extends { id: string }>(
  included: readonly T[],
  drills: readonly T[],
  ids: ReadonlySet<unknown>,
) {
  const lessons = new Map(included.map(item => [item.id, item]));
  for (const drill of drills) {
    if (ids.has(drill.id) && !lessons.has(drill.id)) lessons.set(drill.id, drill);
  }
  return lessons;
}

async function abandon(client: SupabaseClient, candidate: string) {
  try {
    const result = await withProgressDeadline(new AbortController(),
      client.rpc("fictional_abandon_clip", { candidate }));
    if (!result.error && result.data === true) {
      await withProgressDeadline(new AbortController(),
        client.storage.from(slotBucket).remove([candidate]));
    }
  } catch {
    // Never infer permission to delete from a timeout.
  }
}
