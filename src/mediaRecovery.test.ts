import { expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SharedContent } from "./sharedContent";

it("retains both assigned lessons when one video cannot be signed", async () => {
  const rows = [1,2].map(n => ({
    id: "00000000-0000-4000-8000-00000000000"+n, version: 1,
    asset_path: "file"+n, asset_type: "video/mp4", asset_name: "example.mp4",
    content: { sport:"football", title:"Lesson "+n, skill:"Game understanding",
      ages:[], positions:[], levels:[], minutes:3, equipment:"None", lesson:"Read",
      steps:["Look"], cue:"First step", kind:"read" },
  }));
  const client = {
    rpc: () => ({ data: rows }),
    storage: { from: () => ({ createSignedUrl: async (path:string) => {
      if (path==="file1") throw Error("offline");
      return { data: { signedUrl: "https://example.invalid/"+path } };
    } }) },
  } as unknown as SupabaseClient;
  const lessons = await new SharedContent(client).packageIQ("fixture");
  expect(lessons.map(x => x.assetUrl)).toEqual([undefined,"https://example.invalid/file2"]);
  expect(lessons.map(x => x.id)).toEqual(rows.map(x => x.id));
});
