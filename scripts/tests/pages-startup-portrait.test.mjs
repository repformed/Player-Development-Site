import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validatePortraitRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"index.html","before":"c5f9a3e7ee123c042ade456473b89b4d1b85cefe","after":"ef73e71158c67a2db2706f22e5d30aea4bb69f5b"},{"path":"tests/public-features/fast-intro.spec.ts","before":"798534aee562774f1a9c5e206b8170b45f4ddf66","after":"a969f867f9b550b2f306db21c6d60c4b90872935"}];
test("the early portrait requires both exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validatePortraitRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validatePortraitRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validatePortraitRelease(changed, parents));
    }
  }
  assert.throws(() => validatePortraitRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validatePortraitRelease([exact[0],exact[0]], parents));
  assert.throws(() => validatePortraitRelease(exact, ["direct"]));
});
