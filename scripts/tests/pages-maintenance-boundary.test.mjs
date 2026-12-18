import { test } from "node:test";
import assert from "node:assert/strict";
import { maintenanceBoundary } from "../pages-routed-release.mjs";

test("separate maintenance requires exact live identity and controller-only delta", () => {
  const live = {
    sourceSha: "ac4ca653e3eff0b09baf36b17a3464710ffe9661",
    deploymentId: "2081dc57-4fd2-4b94-942a-aa84efbee48a",
  };
  const paths = [
    ".github/workflows/repformed-auto-pages.yml",
    "scripts/pages-release-routing.mjs",
    "scripts/pages-routed-release.mjs",
    "scripts/tests/pages-maintenance-boundary.test.mjs",
  ].map(path => ({ path, after: "a".repeat(40) }));
  maintenanceBoundary(live, paths);
  for (const key of Object.keys(live))
    assert.throws(() => maintenanceBoundary({ ...live, [key]: "different" }, paths));
  for (const path of ["src/Home.tsx", "src/App.tsx", "src/MemberAccount.tsx", "backend/index.ts"])
    assert.throws(() => maintenanceBoundary(live, paths.concat({path, after: "b".repeat(40)})));
  assert.throws(() => maintenanceBoundary(live, paths.slice(1)));
  assert.throws(() => maintenanceBoundary(live, [{...paths[0], after: undefined}, ...paths.slice(1)]));
});
