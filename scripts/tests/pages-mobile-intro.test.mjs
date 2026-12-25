import test from "node:test";
import assert from "node:assert/strict";
import { publicChange, validateIntroRelease } from "../pages-release-routing.mjs";
const [html, spec] = [{"path":"index.html","before":"f274db35f4539822698ecb0f526d9e1f71a325a3","after":"c104a22b1556cbaede844c8f5e5d313f83f48e2e"},{"path":"tests/public-features/fast-intro.spec.ts","after":"8c56631973b1a1064ad917f0af31dc080cbc2e72"}];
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
