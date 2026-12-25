import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateFirstPaintRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"index.html","before":"c17724808d224cf50e1dbea248185d1a3c1d90c5","after":"bf4d213bdd60462ca5f5a9d369f93938412da702"},{"path":"tests/public-features/fast-intro.spec.ts","before":"be1c665d060c26f98a3854f7d0bd8c3d3290f64a","after":"113367506004050c8bb3c7fc0ff65f6ccd8641e0"}];
test("the early photo requires both exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validateFirstPaintRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validateFirstPaintRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validateFirstPaintRelease(changed, parents));
    }
  }
  assert.throws(() => validateFirstPaintRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validateFirstPaintRelease([exact[0],exact[0]], parents));
  assert.throws(() => validateFirstPaintRelease(exact, ["direct"]));
});
