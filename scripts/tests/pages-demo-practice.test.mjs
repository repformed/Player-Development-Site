import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateDemoPracticeRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"src/publicFeatures/demoPractice.ts","before":null,"after":"083dd96c414209838082c84445cb131b8d2400e0"},{"path":"src/FamilyDemo.tsx","before":"98915488e09c9db3989b4bc2ec68c957745a4935","after":"5d4be41ab01fb41fb480d29710418c89f1035e46"},{"path":"src/FamilyTraining.tsx","before":"5f7f78d9097893c8536584b7e52feb816d942640","after":"83645d445abe90b33dc9c12285f3b7379e6a7f37"},{"path":"tests/public-features/shared-practice.spec.ts","before":null,"after":"3815341cadaee231d2fa294c335a21a6355b2d83"}];
test("the fictional practice requires all four exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validateDemoPracticeRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validateDemoPracticeRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validateDemoPracticeRelease(changed, parents));
    }
  }
  assert.throws(() => validateDemoPracticeRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validateDemoPracticeRelease([exact[0], exact[0], exact[2], exact[3]], parents));
  assert.throws(() => validateDemoPracticeRelease(exact, ["direct"]));
});
