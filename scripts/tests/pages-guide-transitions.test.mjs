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
    ["tests/accounts.spec.ts", "a11e9e6d4d669b951507592f40d12743225a3dd1", "0ac34df27ca41e9c1ca82429e3ecae85b40ef051"],
    ["tests/private-workspace.spec.ts", "d320e764dfff8028c18686e5384b9cfe55038261", "dfba9b95e37319e2821aabf89608e3dec0ea06c4"],
    ["tests/demo.spec.ts", "d5e58f48e61d180a71d6c48546049e2d39ac18ab", "2b94472f1e662bc5e4d71444cbd3e9bcdfed05f8"],
  ]) {
    assert.equal(publicChange({ path, before, after }), true);
    assert.equal(publicChange({ path, before: after, after }), false);
    assert.equal(publicChange({ path, before, after: "a".repeat(40) }), false);
    assert.equal(publicChange({ path: "src/MemberAccount.tsx", before, after }), false);
  }
});
