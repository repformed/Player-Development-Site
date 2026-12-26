import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validatePreviewPhotoRelease } from "../pages-release-routing.mjs";
const exact = [{"path":"index.html","before":"bf4d213bdd60462ca5f5a9d369f93938412da702","after":"601a066094daa8a30e137dc6a0f6b37b16c0bdef"},{"path":"tests/public-features/fast-intro.spec.ts","before":"113367506004050c8bb3c7fc0ff65f6ccd8641e0","after":"a39b86285df82e14975334763c33c12d18eaaa79"}];
test("the initial portrait preview requires both exact blobs and a reviewed merge", () => {
  const parents = ["base", "head"];
  validatePreviewPhotoRelease(exact, parents);
  for (const entry of exact) {
    assert.ok(publicChange(entry));
    assert.throws(() => validatePreviewPhotoRelease([entry], parents));
    for (const key of ["before", "after"]) {
      const changed = exact.map(x => x === entry ? {...x,[key]:"wrong"} : x);
      assert.throws(() => validatePreviewPhotoRelease(changed, parents));
    }
  }
  assert.throws(() => validatePreviewPhotoRelease([...exact, {path:"src/Home.tsx"}], parents));
  assert.throws(() => validatePreviewPhotoRelease([exact[0],exact[0]], parents));
  assert.throws(() => validatePreviewPhotoRelease(exact, ["direct"]));
});
