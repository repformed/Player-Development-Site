// Source only. Never import the edge module or invoke a payment provider.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../../backend/functions/athlete-test-checkout/index.ts", import.meta.url),
  "utf8",
);
test("Both return paths lead to private family controls without a profile or a success claim", () => {
  assert.ok(source.includes('const stageOrigin = "https://repformed-v2-stage-20261216.pages.dev";'));
  assert.ok(source.includes('const familyControls = stageOrigin + "/#profiles";'));
  assert.ok(source.includes('"Access-Control-Allow-Origin": stageOrigin,'));
  assert.doesNotMatch(source, /https?:\/\/(?:www\.)?repformed\.com\b|athleteProfile=/i);
  for (const key of ["success_url", "cancel_url"]) {
    assert.deepEqual([...source.matchAll(new RegExp(key + ":\\s*([^,]+),","g"))].map(m=>m[1]), ["familyControls"]);
  }
});
test("The exact private origin and project are required before database initialization", () => {
  assert.ok(source.includes('const stageProject = "https://yerzoxhajfxwxtjmoisy.supabase.co";'));
  const init = source.indexOf("createClient(stageProject,");
  for (const guard of [
    'if (req.headers.get("Origin") !== stageOrigin) return reply(403,',
    'if (Deno.env.get("SUPABASE_URL") !== stageProject) return reply(503,',
  ]) {
    const position = source.indexOf(guard);
    assert.ok(position > source.indexOf("Deno.serve(") && position < init);
  }
});
