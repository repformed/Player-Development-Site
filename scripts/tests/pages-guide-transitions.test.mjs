import { test } from "node:test";
import assert from "node:assert/strict";
import { publicChange } from "../pages-release-routing.mjs";
test("shared navigation is restricted to the exact guide revision", () => {
  const entry = {
    path: "src/App.tsx",
    before: "effb1845c7beeeb633bd56013908e970a21c8fe2",
    after: "54f71cad2e8aee6ead3660b832fdda2c5c2707d2",
  };
  assert.equal(publicChange(entry), true);
  for (const change of [
    {before: undefined}, {after: undefined}, {after: entry.before},
    {path: "src/ParentTracking.tsx"}, {path: "backend/functions/index.ts"},
    {path: "tests/public-guides.spec.ts"},
  ]) assert.equal(publicChange({...entry, ...change}), false);
});
