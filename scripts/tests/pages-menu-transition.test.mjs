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
      "00df0795fe3765a7a380be74cd828c22bafa1481",
    ],
  ],
  [
    "src/AthleteScene.tsx",
    [
      "a63895cf39fa9f43e58178e98c6d0b444c4dbfcb",
      "21f652097952797ec46c3940e62f54d072af9310",
    ],
  ],
  [
    "src/LearningExample.tsx",
    [
      "10b9519480be29ec35cee02356d48f62565efcdc",
      "f0332d22a34619668f6406a0b434d54cdb4a8273",
    ],
  ],
  [
    "src/learningExample.css",
    [
      "b20d6b88476d462a93981c6e552ef828a36bce15",
      "6c3567804d94c12acc8e365a581b7bf70e5f603d",
    ],
  ],
  [
    "tests/public-features/hero-priority.spec.ts",
    [null, "d62a1301be2e4b9c90aadf61a3e43eee635d179b"],
  ],
  [
    "tests/public-features/lesson-visibility.spec.ts",
    [null, "fdf2b432fcd1d8bc1daca9fc301bd158e7cdcbf1"],
  ],
  [
    "tests/public-features/menu-access.spec.ts",
    [null, "ba2a19f5a5ced81daa2922d437ed3895accc3ea2"],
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
test("The menu release requires both parents and the complete eight-file unit", () => {
  validateMenuRelease([...release].reverse(), parents);
  const deny = (changes, ps = parents) =>
    assert.throws(() => validateMenuRelease(changes, ps), /complete reviewed/);
  deny(release, ["base"]);
  deny(release, [...parents, "another"]);
  deny([...release, { path: "src/Home.tsx" }]);
  deny([...release.slice(0, 7), release[0]]);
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
