import { test } from "node:test";
import assert from "node:assert/strict";
import {
  publicChange,
  validateMenuRelease,
} from "../pages-release-routing.mjs";
import { publicPath } from "../pages-public-inputs.mjs";

const release = [
  [
    "index.html",
    [
      "c108cfa8cdde65e63a23415340eba2b20cd07978",
      "b1cf962273c83d822e276378b5aaff3b47aaa317",
    ],
  ],
  [
    "src/App.tsx",
    [
      "54f71cad2e8aee6ead3660b832fdda2c5c2707d2",
      "3264398ddfa011fd640bd54af9cfa1b6ae7d9c81",
    ],
  ],
  [
    "tests/public-features/menu-access.spec.ts",
    [null, "3850fa18847fe8c391075d01b9f6b7beb80380da"],
  ],
].map(([path, [before, after]]) => ({
  path,
  before: before ?? undefined,
  after,
}));
const parents = ["base", "reviewed-head"];
test("Only exact before and after blobs grant the two protected navigation transitions", () => {
  for (const item of release.slice(0, 2)) {
    assert.equal(publicPath(item.path), false);
    assert.equal(publicChange(item), true);
    for (const patch of [
      { before: undefined },
      { after: undefined },
      { before: item.after },
      { before: item.after, after: item.before },
      { after: "a".repeat(40) },
      { path: "src/ParentTracking.tsx" },
      { path: "backend/functions/index.ts" },
      { path: ".github/workflows/repformed-auto-pages.yml" },
    ])
      assert.equal(publicChange({ ...item, ...patch }), false);
  }
});
test("The menu release requires both parents and the complete three-file unit", () => {
  validateMenuRelease([...release].reverse(), parents);
  const deny = (changes, ps = parents) =>
    assert.throws(() => validateMenuRelease(changes, ps), /complete reviewed/);
  deny(release, ["base"]);
  deny(release, [...parents, "another"]);
  deny([...release, { path: "src/Home.tsx" }]);
  deny([...release.slice(0, 2), release[0]]);
  for (const item of release) {
    deny(release.filter((c) => c !== item));
    deny(
      release.map((c) => (c === item ? { ...c, after: "e".repeat(40) } : c)),
    );
    deny(
      release.map((c) => (c === item ? { ...c, before: "e".repeat(40) } : c)),
    );
  }
  // Unrelated changes to ordinary public files keep the existing review process.
  validateMenuRelease([release[2]], ["base"]);
});
