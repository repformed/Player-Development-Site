import { test } from "node:test";
import assert from "node:assert/strict";
import {
  publicChange,
  validateTimingRelease,
} from "../pages-release-routing.mjs";
import { publicPath } from "../pages-public-inputs.mjs";

const release = [
  [
    "index.html",
    [
      "f70b3a294de2dc0aaef577b2d4530dfcbbdb8aa8",
      "c108cfa8cdde65e63a23415340eba2b20cd07978",
    ],
  ],
  [
    "public/service-policies/index.html",
    [
      "e682f82c97b167da0586df918b0195f680b5a584",
      "782b3abe4ce0bfa1b9313300a2883f6c2bab1504",
    ],
  ],
  [
    "tests/approved-field-us-copy.spec.ts",
    [
      "835ee5157e1318945aa060a59f01ee8edd180310",
      "8ddba3908f0af821ca60d5e72405e7bd77d1f7e5",
    ],
  ],
  [
    "tests/package-proposals.spec.ts",
    [
      "2c09517f1ec72c76e94f1966a34dddd07a63057f",
      "ddb15d726427938d8850fa5117c1e7d079e6cad4",
    ],
  ],
  [
    "src/Membership.tsx",
    [
      "783206a236edbee7ab044ad6af22601228389cf0",
      "1f8b4f06e84a16ab96e44df7e68801d8433a9ba3",
    ],
  ],
  [
    "tests/public-features/public-timing.spec.ts",
    [null, "fda141c530d6d9f89456ca15f4d90fad8df4f23b"],
  ],
].map(([path, [before, after]]) => ({
  path,
  before: before ?? undefined,
  after,
}));
const parents = ["base", "reviewed-head"];
test("Only exact before and after blobs grant the four protected transitions", () => {
  for (const item of release.slice(0, 4)) {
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
test("The timing release requires both parents and the complete six-file unit", () => {
  validateTimingRelease([...release].reverse(), parents);
  const deny = (changes, ps = parents) =>
    assert.throws(
      () => validateTimingRelease(changes, ps),
      /complete reviewed/,
    );
  deny(release, ["base"]);
  deny([...release, { path: "src/Home.tsx" }]);
  deny([...release.slice(0, 5), release[0]]);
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
  validateTimingRelease([release[4]], ["base"]);
});
