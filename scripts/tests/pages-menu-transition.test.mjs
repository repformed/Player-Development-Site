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
      "e3d7d3ff0af8b4a453886a3c0b58fb73ca7fb685",
    ],
  ],
  [
    "src/SocialLinks.tsx",
    [
      "251809e5991caab0a12b9e4a669a9ecda9600fdb",
      "43c083b9b226a4a9658cf64166c447ec348e6e1e",
    ],
  ],
  [
    "tests/public-features/menu-access.spec.ts",
    [null, "ce836602e77e0cf77064112139c630dabf219d87"],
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
test("The menu release requires both parents and the complete four-file unit", () => {
  validateMenuRelease([...release].reverse(), parents);
  const deny = (changes, ps = parents) =>
    assert.throws(() => validateMenuRelease(changes, ps), /complete reviewed/);
  deny(release, ["base"]);
  deny(release, [...parents, "another"]);
  deny([...release, { path: "src/Home.tsx" }]);
  deny([...release.slice(0, 3), release[0]]);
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
