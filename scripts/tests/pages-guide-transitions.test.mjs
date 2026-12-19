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
test("public heading checks in shared suites cannot authorize unrelated edits", () => {
  for (const [path, before, after] of [
    ["tests/accounts.spec.ts", "9ef2d8490a68a91c552e745c8fe84588d5deb51c", "2ef2ebf1216919f41123c84a461b71f8a76e57cd"],
    ["tests/private-workspace.spec.ts", "07ff7421be33f4ec6ddef99a74d6e6851658be9d", "ae771a7ca846be2690804541c827fdd03a75791e"],
    ["tests/demo.spec.ts", "d5e58f48e61d180a71d6c48546049e2d39ac18ab", "2b94472f1e662bc5e4d71444cbd3e9bcdfed05f8"],
  ]) {
    assert.equal(publicChange({ path, before, after }), true);
    assert.equal(publicChange({ path, before: after, after }), false);
    assert.equal(publicChange({ path, before, after: "a".repeat(40) }), false);
    assert.equal(publicChange({ path: "src/MemberAccount.tsx", before, after }), false);
  }
});
