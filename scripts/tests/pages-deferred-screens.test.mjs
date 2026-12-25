import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateScreenRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"tests/accounts.spec.ts","before":"ee1db4b66773b128a7552e0fa739fdc8a27054fd","after":"d57c9bcb428e01d4663e790efe5c70c0cefadcf2"},{"path":"src/App.tsx","before":"f3d898b1fbc868543f18bc83fdf7d9daaf94ffd9","after":"16273ea17c0c967070abdde8864ed9ceb8b1ffb0"},{"path":"tests/public-features/deferred-screens.spec.ts","before":null,"after":"1d9d42ea2b7181bb14abdbfdedb242f0907214e1"}];
test("the screen split requires all three exact blobs and a reviewed merge", () => {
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
  assert.throws(() => validateScreenRelease([exact[0],exact[1],exact[0]], parents));
  assert.throws(() => validateScreenRelease(exact, ["direct"]));
});
