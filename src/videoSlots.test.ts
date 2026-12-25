import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TRAINING_POSITIONS } from "./model";
import {
  assignedLessons,
  changeVideo,
  slotCount,
  videoIssue,
  validCatalog,
  unitOf,
  videoTracks,
} from "./videoSlots";

const catalog = videoTracks.flatMap((track) =>
  Array.from({ length: track === "Football IQ" ? 48 : 12 }, (_, i) => ({
    track,
    unit: i + 1,
    title: "Demo",
    object_path: null,
    revision: 2,
    can_restore: false,
  })),
);
it("offers exactly the twelve requested positions and complete 24-week coverage", () => {
  expect(TRAINING_POSITIONS).toEqual([
    "Quarterback",
    "Running back",
    "Tight end",
    "Offensive line",
    "Wide receiver",
    "Defensive line",
    "Linebacker",
    "Safety",
    "Cornerback",
    "Kicker",
    "Punter",
    "Long snapper",
  ]);
  expect(slotCount).toBe(216);
  expect(validCatalog(catalog)).toBe(true);
  expect(validCatalog(catalog.slice(1))).toBe(false);
  expect(validCatalog([catalog[1], ...catalog.slice(1)])).toBe(false);
  for (let w = 1; w <= 12; w++)
    expect([unitOf(w), unitOf(w + 12)]).toEqual([w, w]);
});
it("blocks empty, oversized and incorrectly typed uploads", () => {
  const file = {
    name: "lesson.MP4",
    type: "video/mp4",
    size: 52428800,
  } as File;
  expect(videoIssue(file)).toBe("");
  for (const changes of [
    { size: 0 },
    { size: 52428801 },
    { type: "text/plain" },
    { name: "file.mov" },
  ])
    expect(videoIssue({ ...file, ...changes } as File)).toBeTruthy();
});
it("does not confirm a stale revision or failed upload", async () => {
  const rpc = vi.fn().mockResolvedValue({ data: 2 });
  const upload = vi.fn().mockResolvedValue({ error: true });
  const client = {
    rpc,
    storage: { from: () => ({ upload }) },
  } as unknown as SupabaseClient;
  await expect(
    changeVideo(client, "owner", catalog[0], "publish", {
      name: "a.mp4",
      type: "video/mp4",
      size: 20,
    } as File),
  ).rejects.toThrow("Upload failed");
  expect(rpc).toHaveBeenCalledWith("fictional_abandon_clip", { candidate: upload.mock.calls[0][0] });
  await expect(
    changeVideo(client, "owner", catalog[0], "restore"),
  ).rejects.toThrow("Refresh");
  expect(rpc).toHaveBeenCalledWith("fictional_video_set", {
    chosen_track: "Football IQ",
    chosen_unit: 1,
    expected_revision: 2,
    operation: "restore",
    uploaded: null,
  });
});

it("keeps assigned package media and fills only assigned gaps", () => {
  const current = { id: "lesson", video: "approved" };
  const extra = { id: "extra", video: "supplement" };
  const result = assignedLessons([current], [
    { id: "lesson", video: "previous" }, extra, { id: "other", video: "unassigned" },
  ], new Set(["lesson", "extra"]));
  expect([...result.values()]).toEqual([current, extra]);
});

it.each([true, false, null])("requires confirmed abandonment before cleanup (%s)", async allowed => {
  const remove = vi.fn();
  const rpc = vi.fn().mockRejectedValueOnce(Error("lost response"))
    .mockResolvedValueOnce({ data: allowed });
  const upload = vi.fn().mockResolvedValue({});
  const client = { rpc, storage: { from: () => ({ upload, remove }) } } as unknown as SupabaseClient;
  await expect(changeVideo(client, "owner", catalog[0], "publish", {
    name: "a.mp4", type: "video/mp4", size: 20,
  } as File)).rejects.toThrow("Refresh");
  const candidate = upload.mock.calls[0][0];
  expect(rpc).toHaveBeenLastCalledWith("fictional_abandon_clip", { candidate });
  if (allowed) expect(remove).toHaveBeenCalledWith([candidate]);
  else expect(remove).not.toHaveBeenCalled();
});

it("recovers if the server saved the upload but the response was lost", async () => {
  const remove = vi.fn();
  const rpc = vi.fn().mockResolvedValue({ data: true });
  const upload = vi.fn().mockRejectedValue(Error("response lost"));
  const client = { rpc, storage: { from: () => ({ upload, remove }) } } as unknown as SupabaseClient;
  await expect(changeVideo(client, "owner", catalog[0], "publish", {
    name: "a.mp4", type: "video/mp4", size: 20,
  } as File)).rejects.toThrow("Upload failed");
  await vi.waitFor(() => expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]));
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("stops waiting for an unresponsive catalog write", async () => {
  vi.useFakeTimers();
  try {
    const client = { rpc: () => new Promise(() => {}) } as unknown as SupabaseClient;
    const result = expect(changeVideo(client, "owner", catalog[0], "restore")).rejects.toThrow("Refresh");
    await vi.advanceTimersByTimeAsync(12001);
    await result;
  } finally {
    vi.useRealTimers();
  }
});
