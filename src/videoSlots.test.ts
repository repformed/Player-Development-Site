import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { TRAINING_POSITIONS } from "./model";
import {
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
  expect(rpc).not.toHaveBeenCalled();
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
