import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateIntroRelease } from "../pages-release-routing.mjs";
const [html, spec] = [{"path":"index.html","before":"f274db35f4539822698ecb0f526d9e1f71a325a3","after":"f4e345d8f1407d1925d172db35877de28e03c79e"},{"path":"tests/public-features/fast-intro.spec.ts","after":"3c97e1e9f53d4de34e7915d4e905473044815812"}];
test("mobile intro must match the exact HTML transition and its new test", () => {
  const parents = ["base","head"];
  assert.ok(publicChange(html));
  assert.equal(publicChange({...html,before:"wrong"}),false);
  assert.equal(publicChange({...html,after:"wrong"}),false);
  validateIntroRelease([html, spec], parents);
  for (const changes of [[html],[html,html],[html,{...spec,after:"wrong"}],
    [html,{...spec,before:"existing"}],[html,spec,{path:"src/Home.tsx"}]])
    assert.throws(() => validateIntroRelease(changes,parents));
  assert.throws(() => validateIntroRelease([html, spec], ["direct"]));
});
