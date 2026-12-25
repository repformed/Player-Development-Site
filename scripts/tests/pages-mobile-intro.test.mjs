import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateIntroRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"index.html","before":"f274db35f4539822698ecb0f526d9e1f71a325a3","after":"c5f9a3e7ee123c042ade456473b89b4d1b85cefe"},{"path":"tests/public-features/fast-intro.spec.ts","before":null,"after":"798534aee562774f1a9c5e206b8170b45f4ddf66"},{"path":"src/pwa.ts","before":"44a05e3b5439b97dd7114072d8610bb56859d587","after":"a116186027ad124a1c3af06a07b80dd69d2b410c"}];
test("the home startup change requires its exact prompt handoff and tests", () => {
  const parents = ["base", "head"];
  validateIntroRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validateIntroRelease(exact.filter(x => x !== entry), parents));
    for (const key of ["before", "after"]) {
      const changes = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validateIntroRelease(changes, parents));
    }
  }
  assert.throws(() => validateIntroRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validateIntroRelease([exact[0],exact[1],exact[1]], parents));
  assert.throws(() => validateIntroRelease(exact, ["direct"]));
});
