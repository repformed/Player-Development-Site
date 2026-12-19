import process from "node:process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { publicChange } from "../pages-release-routing.mjs";
import { baselineChain } from "../pages-routed-release.mjs";

// The maintenance bootstrap was single-use. The public controller must
// neither inherit unpublished maintenance nor classify it as a public delta.
test("public controller requires deployment of the maintenance predecessor", async () => {
  const production = "ac4ca653e3eff0b09baf36b17a3464710ffe9661";
  const merge = "3e1e53be1b79bbd18e75f28a856528f7943daa57";
  for (const path of ["src/ParentTracking.tsx", "src/MemberAccount.tsx", "src/WeekOnePractice.tsx", "src/mobile.ts"])
    assert.equal(publicChange({path, before: production, after: merge}), false);
  await assert.rejects(baselineChain(process.env.PUBLIC_TEST_SOURCE || process.cwd(),
    { kind: "controller-bootstrap", sourceSha: merge, baselineSha: merge },
    { sourceSha: production }), /Bootstrap must start at independently reconciled production/);
});
