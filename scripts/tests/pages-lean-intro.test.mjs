import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateLeanIntroRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"index.html","before":"601a066094daa8a30e137dc6a0f6b37b16c0bdef","after":"bf4d213bdd60462ca5f5a9d369f93938412da702"},{"path":"tests/public-features/fast-intro.spec.ts","before":"a39b86285df82e14975334763c33c12d18eaaa79","after":"4bff8917031cf30bf18ec30c2564812051f723f3"}];
test("the external portrait requires both exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validateLeanIntroRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validateLeanIntroRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validateLeanIntroRelease(changed, parents));
    }
  }
  assert.throws(() => validateLeanIntroRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validateLeanIntroRelease([exact[0],exact[0]], parents));
  assert.throws(() => validateLeanIntroRelease(exact, ["direct"]));
});
