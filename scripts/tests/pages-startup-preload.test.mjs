import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validatePreloadRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"index.html","before":"ef73e71158c67a2db2706f22e5d30aea4bb69f5b","after":"c17724808d224cf50e1dbea248185d1a3c1d90c5"},{"path":"tests/public-features/fast-intro.spec.ts","before":"a969f867f9b550b2f306db21c6d60c4b90872935","after":"be1c665d060c26f98a3854f7d0bd8c3d3290f64a"}];
test("the early preload requires both exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validatePreloadRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validatePreloadRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validatePreloadRelease(changed, parents));
    }
  }
  assert.throws(() => validatePreloadRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validatePreloadRelease([exact[0],exact[0]], parents));
  assert.throws(() => validatePreloadRelease(exact, ["direct"]));
});
