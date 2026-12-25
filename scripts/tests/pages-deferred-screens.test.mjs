import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateScreenRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"src/App.tsx","before":"f3d898b1fbc868543f18bc83fdf7d9daaf94ffd9","after":"bc744c4be145989c770d036021fee569ef3102ff"},{"path":"tests/public-features/deferred-screens.spec.ts","before":null,"after":"c2f875162e166f6a7648e95459bbc6483ce9fd22"}];
test("the screen split requires both exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validateScreenRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validateScreenRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validateScreenRelease(changed, parents));
    }
  }
  assert.throws(() => validateScreenRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validateScreenRelease([exact[0],exact[0]], parents));
  assert.throws(() => validateScreenRelease(exact, ["direct"]));
});
