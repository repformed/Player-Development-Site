import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateVisitorRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"src/App.tsx","before":"16273ea17c0c967070abdde8864ed9ceb8b1ffb0","after":"5c95422706d0bf0eee497e349526a82b2f206899"},{"path":"tests/public-features/visitor-screens.spec.ts","before":null,"after":"2d62c8c42526f13ac488710a8bdef2b89bd1bca7"}];
test("the visitor screen split requires both exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validateVisitorRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validateVisitorRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validateVisitorRelease(changed, parents));
    }
  }
  assert.throws(() => validateVisitorRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validateVisitorRelease([exact[0],exact[0]], parents));
  assert.throws(() => validateVisitorRelease(exact, ["direct"]));
});
