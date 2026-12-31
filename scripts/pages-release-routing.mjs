// Trusted routing is dependency-free. Source parsers run only in the uncredentialed build.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { must, workflowPath, templatePin } from "./pages-auto-scope.mjs";
import {
  treeInventory,
  publicPath,
  publicModuleImports,
  narrowPublicDelta,
} from "./pages-public-inputs.mjs";
import {
  protectedScope,
  readerDocuments,
  readerLinkDelta,
  developmentDependencyDelta,
} from "./pages-protected-scope.mjs";
import {
  publicReviewEvidence,
  sourceAuthorization,
  sameSourceAuthorization,
} from "./pages-public-evidence.mjs";
import { createHash } from "node:crypto";
// Start the next controller only from the verified production merge preceding #183.
export const operationalBootstrapBase = "670db5fe7756d3dd8dbc714e13436cb3b0a6e52a";

// Only the complete 53-path transition from 767ad78 to 7141df7.
// Pin paths AND before/after Git blob identities. No general path expansion.
export function completeGuideUpdate(changes) {
  if(changes.length!==53) return false;
  const tuples=changes.map(x=>[x.path,x.before??null,x.after])
    .sort((a,b)=>a[0]===b[0]?0:a[0]<b[0]?-1:1);
  return createHash("sha256").update(JSON.stringify(tuples)).digest("hex")===
    "5b07ff169f35465f6f75ca1f28b191fa90b9a3c84bbbb93324348a8d52d9b752";
}
const git = (source, args) =>
  execFileSync("git", args, { cwd: source, encoding: "utf8" }).trimEnd();
const read = (source, ref, path) =>
  execFileSync("git", ["show", ref + ":" + path], {
    cwd: source,
    encoding: "utf8",
  });
const sha = (x) => /^[a-f0-9]{40}$/.test(x || "");
const packagePaths = new Set(["package.json", "package-lock.json"]);
export function changedPaths(source, before, after) {
  const a = treeInventory(source, before),
    b = treeInventory(source, after),
    changes = [];
  for (const path of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(path),
      y = b.get(path);
    if (x?.sha === y?.sha && x?.mode === y?.mode) continue;
    must(
      (!x || x.mode === "100644") &&
        (!y || y.mode === "100644") &&
        (!y || y.type === "blob"),
      "Executable/link/submodule changes require separate control review",
    );
    changes.push({ path, before: x?.sha, after: y?.sha });
  }
  return changes;
}
// Shared entry points and tests stay protected outside these exact PR 55 transitions.
// Both the source and destination Git blobs must match. Review and CI still apply.
const guideTransitions = new Map(Object.entries({
  "index.html": [
    "ea8f4eadfec4704f9ad9222a03b23b5f770a1b3d",
    "f70b3a294de2dc0aaef577b2d4530dfcbbdb8aa8"
  ],
  "public/learn/index.html": [
    null,
    "c7c724f1975313d425950d8f851eb5c8aa133868"
  ],
  "public/learn/library.css": [
    null,
    "965a647121465caf0a95c47d35850c8df1f5b504"
  ],
  "public/service-policies/index.html": [
    "0f949707a66b8dff78af404a72cef742a2d46660",
    "e682f82c97b167da0586df918b0195f680b5a584"
  ],
  "src/App.tsx": [
    "effb1845c7beeeb633bd56013908e970a21c8fe2",
    "54f71cad2e8aee6ead3660b832fdda2c5c2707d2"
  ],
  "src/FamilyDemo.tsx": [
    "0202d9e3c42ccabfed828db497864639fb4c3cfb",
    "825dc4d117a15aeede8eb618057aad0f74c06c14"
  ],
  "tests/accounts.spec.ts": [
    "9ef2d8490a68a91c552e745c8fe84588d5deb51c",
    "2ef2ebf1216919f41123c84a461b71f8a76e57cd"
  ],
  "tests/demo.spec.ts": [
    "d5e58f48e61d180a71d6c48546049e2d39ac18ab",
    "2b94472f1e662bc5e4d71444cbd3e9bcdfed05f8"
  ],
  "tests/home-package-journey.spec.ts": [
    "11e91cf4736fafb5d42ac86671884fac62bdb22c",
    "7259aeb7889c78e9c841abe3e9f2daf36479f871"
  ],
  "tests/interest-intake.spec.ts": [
    "9b9a2f25ee3b6981ac22cd723dc56d7eba66f5b0",
    "0cecc0e0a9896b73cec8c2408463b13cd03c67c4"
  ],
  "tests/learning-example.spec.ts": [
    "bf0e7eb5404230c86fc8cced950c1796b8cda8e9",
    "5ddb58006c096a51f2dbe0146547c5442102ba2f"
  ],
  "tests/mobile.spec.ts": [
    "cc5392cf501a999cb16b1a3c533e0304547fb3d2",
    "f374ef6e49bf8ad98cb1aa15e628bfac3b0bd923"
  ],
  "tests/official-socials.spec.ts": [
    "71949b98c8b88fec69cd4638f2a41c8fd5b3258a",
    "9a4f1dcbe6acc7edce1348e9ab98bf74a7772941"
  ],
  "tests/private-workspace.spec.ts": [
    "07ff7421be33f4ec6ddef99a74d6e6851658be9d",
    "ae771a7ca846be2690804541c827fdd03a75791e"
  ],
  "tests/professional-prelaunch.spec.ts": [
    "247fa950e6f47fc53b3e35b9f330e19de182a1c3",
    "3d21f467b37b16131672d7f556608827b79a412a"
  ],
  "tests/public-accessibility-controls.spec.ts": [
    "78e504c0c76a48ed97c8bab6361a8c6a2ca2ae9c",
    "811646037a937a56b138b3ac233656091cba22db"
  ],
  "tests/public-guides.spec.ts": [
    "76e78d15870ebdbb173079932c7beae32e0acff5",
    "6e93b6db7c217a58290f16350d1655562152fa5b"
  ],
  "tests/public-home-focus.spec.ts": [
    "39b8e0ac6b0ab018cece0adce20a4ecfa3b7527f",
    "f1291a43afd14bf9af668bb90985ca807f9780ad"
  ],
  "tests/search-metadata.spec.ts": [
    "e6420926ff2567908e2e78ac6dbf6fffc3bbb3b2",
    "49e09d5f99133e7ef2f28089e01eae12feea3396"
  ],
  "tests/startup-fallback.spec.ts": [
    "4d89d0427715e8a0eacfede4f9c9da65d1a2fd52",
    "ab4c79e33bcf02284920da4febcb3fee0bae408d"
  ],
  "tests/views.spec.ts": [
    "7f426b35344bb7cdc03f41fde92173d01cd0a6f0",
    "18a7d1960f0c2a56258c4abd3d392746519e71dd"
  ]
}));
// #71 may change four protected files only with its exact public copy and tests.
// Keep the historic guide transitions separate. No path becomes generally editable.
const timingProtected = new Map([
  ["index.html", ["f70b3a294de2dc0aaef577b2d4530dfcbbdb8aa8", "c108cfa8cdde65e63a23415340eba2b20cd07978"]],
  ["public/service-policies/index.html", ["e682f82c97b167da0586df918b0195f680b5a584", "782b3abe4ce0bfa1b9313300a2883f6c2bab1504"]],
  ["tests/approved-field-us-copy.spec.ts", ["835ee5157e1318945aa060a59f01ee8edd180310", "8ddba3908f0af821ca60d5e72405e7bd77d1f7e5"]],
  ["tests/package-proposals.spec.ts", ["2c09517f1ec72c76e94f1966a34dddd07a63057f", "ddb15d726427938d8850fa5117c1e7d079e6cad4"]],
]);
const timingRelease = new Map([
  ...timingProtected,
  ["src/Membership.tsx", ["783206a236edbee7ab044ad6af22601228389cf0", "1f8b4f06e84a16ab96e44df7e68801d8433a9ba3"]],
  ["tests/public-features/public-timing.spec.ts", [null, "fda141c530d6d9f89456ca15f4d90fad8df4f23b"]],
]);
function matches(change, table) {
  const pair = table.get(change.path);
  return Boolean(pair && pair[0] === (change.before ?? null) && pair[1] === change.after);
}
export function validateTimingRelease(delta, parents) {
  if (!delta.some((change) => matches(change, timingProtected))) return;
  must(
    parents.length === 2 &&
      delta.length === timingRelease.size &&
      new Set(delta.map((change) => change.path)).size === timingRelease.size &&
      delta.every((change) => matches(change, timingRelease)),
    "Protected timing files require the complete reviewed #71 merge",
  );
}
// The shared entry points stay protected. Only the two specific transitions
// below can accompany the complete, independently reviewed #79 merge.
const menuProtected = new Map([
  ["index.html", ["c108cfa8cdde65e63a23415340eba2b20cd07978", "b1cf962273c83d822e276378b5aaff3b47aaa317"]],
  ["src/App.tsx", ["54f71cad2e8aee6ead3660b832fdda2c5c2707d2", "00df0795fe3765a7a380be74cd828c22bafa1481"]],
]);
const menuRelease = new Map([
  ...menuProtected,
  ["src/AthleteScene.tsx", ["a63895cf39fa9f43e58178e98c6d0b444c4dbfcb", "21f652097952797ec46c3940e62f54d072af9310"]],
  ["src/LearningExample.tsx", ["10b9519480be29ec35cee02356d48f62565efcdc", "f0332d22a34619668f6406a0b434d54cdb4a8273"]],
  ["src/learningExample.css", ["b20d6b88476d462a93981c6e552ef828a36bce15", "6c3567804d94c12acc8e365a581b7bf70e5f603d"]],
  ["tests/public-features/hero-priority.spec.ts", [null, "d62a1301be2e4b9c90aadf61a3e43eee635d179b"]],
  ["tests/public-features/lesson-visibility.spec.ts", [null, "fdf2b432fcd1d8bc1daca9fc301bd158e7cdcbf1"]],
  ["tests/public-features/menu-access.spec.ts", [null, "ba2a19f5a5ced81daa2922d437ed3895accc3ea2"]],
]);
export function validateMenuRelease(delta, parents) {
  if (!delta.some((change) => matches(change, menuProtected))) return;
  must(
    parents.length === 2 &&
      delta.length === menuRelease.size &&
      new Set(delta.map((change) => change.path)).size === menuRelease.size &&
      delta.every((change) => matches(change, menuRelease)),
    "Protected navigation files require the complete reviewed #79 merge",
  );
}
// The shared HTML entry stays protected except for this exact three-file change.
const introRelease = new Map([
  ["index.html",["f274db35f4539822698ecb0f526d9e1f71a325a3","c5f9a3e7ee123c042ade456473b89b4d1b85cefe"]],
  ["tests/public-features/fast-intro.spec.ts",[null,"798534aee562774f1a9c5e206b8170b45f4ddf66"]],
  ["src/pwa.ts",["44a05e3b5439b97dd7114072d8610bb56859d587","792b3f83a8f460144499f2580dd045b11dfba6d1"]],
]);
export function validateIntroRelease(delta, parents) {
  if (!delta.some(x => matches(x, introRelease))) return;
  must(parents.length === 2 && delta.length === introRelease.size &&
    new Set(delta.map(x => x.path)).size === introRelease.size &&
    delta.every(x => matches(x, introRelease)),
    "The mobile intro requires its complete reviewed merge and regression test");
}
// The mobile portrait can ship only with its corresponding delayed-load check.
const portraitRelease = new Map([
  ["index.html",["c5f9a3e7ee123c042ade456473b89b4d1b85cefe","ef73e71158c67a2db2706f22e5d30aea4bb69f5b"]],
  ["tests/public-features/fast-intro.spec.ts",["798534aee562774f1a9c5e206b8170b45f4ddf66","a969f867f9b550b2f306db21c6d60c4b90872935"]],
]);
export function validatePortraitRelease(delta, parents) {
  if (!delta.some(x => matches(x, portraitRelease))) return;
  must(parents.length === 2 && delta.length === portraitRelease.size &&
    new Set(delta.map(x => x.path)).size === portraitRelease.size &&
    delta.every(x => matches(x, portraitRelease)),
    "The mobile portrait requires the complete reviewed merge");
}
// The early preload can ship only with its corresponding delayed-load check.
const preloadRelease = new Map([
  ["index.html",["ef73e71158c67a2db2706f22e5d30aea4bb69f5b","c17724808d224cf50e1dbea248185d1a3c1d90c5"]],
  ["tests/public-features/fast-intro.spec.ts",["a969f867f9b550b2f306db21c6d60c4b90872935","be1c665d060c26f98a3854f7d0bd8c3d3290f64a"]],
]);
export function validatePreloadRelease(delta, parents) {
  if (!delta.some(x => matches(x, preloadRelease))) return;
  must(parents.length === 2 && delta.length === preloadRelease.size &&
    new Set(delta.map(x => x.path)).size === preloadRelease.size &&
    delta.every(x => matches(x, preloadRelease)),
    "The early preload requires the complete reviewed merge");
}
const firstPaintRelease = new Map([["index.html",["c17724808d224cf50e1dbea248185d1a3c1d90c5","bf4d213bdd60462ca5f5a9d369f93938412da702"]],["tests/public-features/fast-intro.spec.ts",["be1c665d060c26f98a3854f7d0bd8c3d3290f64a","113367506004050c8bb3c7fc0ff65f6ccd8641e0"]]]);
export function validateFirstPaintRelease(delta, parents) {
  if (!delta.some(x => matches(x, firstPaintRelease))) return;
  must(parents.length === 2 && delta.length === firstPaintRelease.size &&
    new Set(delta.map(x => x.path)).size === firstPaintRelease.size &&
    delta.every(x => matches(x, firstPaintRelease)),
    "The early photo display requires the complete reviewed merge");
}
const previewPhotoRelease = new Map([["index.html",["bf4d213bdd60462ca5f5a9d369f93938412da702","601a066094daa8a30e137dc6a0f6b37b16c0bdef"]],["tests/public-features/fast-intro.spec.ts",["113367506004050c8bb3c7fc0ff65f6ccd8641e0","a39b86285df82e14975334763c33c12d18eaaa79"]]]);
export function validatePreviewPhotoRelease(delta, parents) {
  if (!delta.some(x => matches(x, previewPhotoRelease))) return;
  must(parents.length === 2 && delta.length === previewPhotoRelease.size &&
    new Set(delta.map(x => x.path)).size === previewPhotoRelease.size &&
    delta.every(x => matches(x, previewPhotoRelease)),
    "The initial portrait preview display requires the complete reviewed merge");
}
const leanIntroRelease = new Map([["index.html",["601a066094daa8a30e137dc6a0f6b37b16c0bdef","bf4d213bdd60462ca5f5a9d369f93938412da702"]],["tests/public-features/fast-intro.spec.ts",["a39b86285df82e14975334763c33c12d18eaaa79","4bff8917031cf30bf18ec30c2564812051f723f3"]]]);
export function validateLeanIntroRelease(delta, parents) {
  if (!delta.some(x => matches(x, leanIntroRelease))) return;
  must(parents.length === 2 && delta.length === leanIntroRelease.size &&
    new Set(delta.map(x => x.path)).size === leanIntroRelease.size &&
    delta.every(x => matches(x, leanIntroRelease)),
    "The external portrait display requires the complete reviewed merge");
}
const visitorRelease = new Map([["src/App.tsx",["16273ea17c0c967070abdde8864ed9ceb8b1ffb0","5c95422706d0bf0eee497e349526a82b2f206899"]],["tests/public-features/visitor-screens.spec.ts",[null,"2d62c8c42526f13ac488710a8bdef2b89bd1bca7"]]]);
export function validateVisitorRelease(delta, parents) {
  if (!delta.some(x => matches(x, visitorRelease))) return;
  must(parents.length === 2 && delta.length === visitorRelease.size &&
    new Set(delta.map(x => x.path)).size === visitorRelease.size &&
    delta.every(x => matches(x, visitorRelease)),
    "The visitor screen split requires the complete reviewed merge");
}
const demoPracticeRelease = new Map([["src/publicFeatures/demoPractice.ts",[null,"083dd96c414209838082c84445cb131b8d2400e0"]],["src/FamilyDemo.tsx",["98915488e09c9db3989b4bc2ec68c957745a4935","5d4be41ab01fb41fb480d29710418c89f1035e46"]],["src/FamilyTraining.tsx",["5f7f78d9097893c8536584b7e52feb816d942640","83645d445abe90b33dc9c12285f3b7379e6a7f37"]],["tests/public-features/shared-practice.spec.ts",[null,"3815341cadaee231d2fa294c335a21a6355b2d83"]]]);
export function validateDemoPracticeRelease(delta, parents) {
  if (!delta.some(x => matches(x, demoPracticeRelease))) return;
  must(parents.length === 2 && delta.length === demoPracticeRelease.size &&
    new Set(delta.map(x => x.path)).size === demoPracticeRelease.size &&
    delta.every(x => matches(x, demoPracticeRelease)),
    "The fictional practice update requires the complete reviewed merge");
}
// Validate the complete independently reviewed screen-loading change.
const screenRelease = new Map([["tests/accounts.spec.ts",["ee1db4b66773b128a7552e0fa739fdc8a27054fd","d57c9bcb428e01d4663e790efe5c70c0cefadcf2"]],["src/App.tsx",["f3d898b1fbc868543f18bc83fdf7d9daaf94ffd9","16273ea17c0c967070abdde8864ed9ceb8b1ffb0"]],["tests/public-features/deferred-screens.spec.ts",[null,"1d9d42ea2b7181bb14abdbfdedb242f0907214e1"]]]);
export function validateScreenRelease(delta, parents) {
  if (!delta.some(x => matches(x, screenRelease))) return;
  must(parents.length === 2 && delta.length === screenRelease.size &&
    new Set(delta.map(x => x.path)).size === screenRelease.size &&
    delta.every(x => matches(x, screenRelease)),
    "Deferred screens require their exact matching tests and reviewed merge");
}
export function publicChange(change) {
  return publicPath(change.path) || matches(change, guideTransitions) || matches(change, timingProtected) || matches(change, menuProtected) || matches(change, introRelease) || matches(change, portraitRelease) || matches(change, preloadRelease) || matches(change, firstPaintRelease) || matches(change, previewPhotoRelease) || matches(change, leanIntroRelease) || matches(change, visitorRelease) || matches(change, demoPracticeRelease) || matches(change, screenRelease);
}
export function frozenControls(source, control, selected) {
  const changes = changedPaths(source, control, selected);
  const expected = read(source, control, workflowPath).replaceAll(
    templatePin,
    control,
  );
  must(
    read(source, selected, workflowPath) === expected,
    "Exact independently reviewed controller/workflow pin required",
  );
  const exactGuideTree=completeGuideUpdate(changes.filter(x=>x.path!==workflowPath));
  for (const change of changes) {
    const { path } = change;
    must(
      path === workflowPath || exactGuideTree ||
        publicChange(change) ||
        readerDocuments.has(path) ||
        packagePaths.has(path),
      "Cumulative protected state changed: " + path,
    );
  }
  if (changes.some((x) => packagePaths.has(x.path)))
    developmentDependencyDelta(
      ...[control, selected].map((ref) =>
        JSON.parse(read(source, ref, "package.json")),
      ),
      ...[control, selected].map((ref) =>
        JSON.parse(read(source, ref, "package-lock.json")),
      ),
    );
  return changes;
}
export async function routedScope(
  source,
  control,
  selected,
  { syntax = false, syntaxTools = source } = {},
) {
  must(
    sha(control) &&
      sha(selected) &&
      git(source, ["rev-parse", "HEAD"]) === selected,
    "Exact source/controller checkout required",
  );
  execFileSync("git", ["merge-base", "--is-ancestor", control, selected], {
    cwd: source,
    stdio: "pipe",
  });
  const inherited = frozenControls(source, control, selected);
  const parents = git(source, ["show", "-s", "--format=%P", selected])
    .split(" ")
    .filter(Boolean);
  must(
    parents.length === 1 || parents.length === 2,
    "Unsupported main commit shape",
  );
  const baselineSha = parents[0];
  const delta = changedPaths(source, baselineSha, selected);
  must(delta.length > 0, "No main-source change");
  validateTimingRelease(delta, parents);
  validateMenuRelease(delta, parents);
  validateIntroRelease(delta, parents);
  validatePortraitRelease(delta, parents);
  validatePreloadRelease(delta, parents);
  validateFirstPaintRelease(delta, parents);
  validatePreviewPhotoRelease(delta, parents);
  validateLeanIntroRelease(delta, parents);
  validateVisitorRelease(delta, parents);
  validateDemoPracticeRelease(delta, parents);
  validateScreenRelease(delta, parents);
  let kind;
  const exactControlTree = inherited.every((x) => x.path === workflowPath);
  if (
    exactControlTree &&
    baselineSha === operationalBootstrapBase &&
    parents.length === 2
  )
    kind = "controller-bootstrap";
  else if (delta.every((x) => packagePaths.has(x.path))) {
    kind = "development-dependencies";
    protectedScope(source, baselineSha, selected);
  } else if (delta.every((x) => readerDocuments.has(x.path))) {
    kind = "reader-documentation";
    protectedScope(source, baselineSha, selected);
  } else {
    must(
      (parents.length===2 && completeGuideUpdate(delta)) || delta.every(publicChange),
      "Mixed/protected main change has no automatic release category",
    );
    kind = "public-feature";
    if (syntax) {
      const ts = createRequire(resolve(syntaxTools, "package.json"))(
        "typescript",
      );
      const guideMerge=parents.length===2 && completeGuideUpdate(delta);
      for (const x of delta)
        if (
          x.after &&
          /\.(?:tsx?|jsx?)$/.test(x.path) &&
          !x.path.startsWith("tests/")
        )
          publicModuleImports(
            x.path,
            x.before ? read(source, baselineSha, x.path) : "",
            read(source, selected, x.path),
            ts,
            guideMerge,
          );
    }
  }
  return {
    kind,
    sourceSha: selected,
    sourceTree: git(source, ["rev-parse", selected + "^{tree}"]),
    controlSha: control,
    baselineSha,
    parents,
    changes: delta,
  };
}
function coarseNarrow(source, before, after) {
  const paths = changedPaths(source, before, after);
  must(
    paths.length > 0 &&
      paths.every(
        (x) =>
          x.before &&
          x.after &&
          (x.path === "src/Home.tsx" ||
            [
              "src/memberships.css",
              "public/help.css",
              "public/learn/guides.css",
              "public/online-football-training/index.html",
              "public/football-iq/index.html",
              "public/offensive-line-fundamentals/index.html",
              "public/parent-guide/index.html",
            ].includes(x.path)),
      ),
    "Unreviewed non-narrow source has no authority",
  );
  return paths.map((x) => x.path);
}
export async function routeAuthorization(source, scope, restRead, graphRead) {
  let authorization;
  if (scope.kind === "public-feature" && scope.parents.length === 1)
    authorization = await sourceAuthorization(
      source,
      scope.sourceSha,
      restRead,
      graphRead,
      { delta: async (s, a, b) => coarseNarrow(s, a, b) },
    );
  else {
    authorization = await publicReviewEvidence(
      scope.sourceSha,
      restRead,
      graphRead,
    );
    must(
      authorization && authorization.reviewedTree === scope.sourceTree,
      "Current exact-tree independent review required for protected/merged release",
    );
    const pr = await restRead(
      "/repos/repformed/Player-Development-Site/pulls/" +
        authorization.prNumber,
    );
    const commit = await restRead(
      "/repos/repformed/Player-Development-Site/git/commits/" + scope.sourceSha,
    );
    must(
      scope.parents.length === 2 &&
        commit.parents?.length === 2 &&
        commit.parents[0].sha === scope.baselineSha &&
        commit.parents[1].sha === authorization.reviewedHead &&
        pr.base.sha === scope.baselineSha &&
        pr.merge_commit_sha === scope.sourceSha,
      "Authenticated merge parents/base/head association required",
    );
  }
  return { ...scope, authorization };
}
export async function revalidateAuthorization(
  source,
  route,
  restRead,
  graphRead,
) {
  const scope = await routedScope(source, route.controlSha, route.sourceSha);
  must(
    scope.kind === route.kind &&
      scope.sourceTree === route.sourceTree &&
      scope.baselineSha === route.baselineSha,
    "Fresh main route differs",
  );
  const fresh = await routeAuthorization(source, scope, restRead, graphRead);
  sameSourceAuthorization(route.authorization, fresh.authorization);
  return fresh;
}
export async function validateUncredentialedRoute(
  source,
  route,
  { syntaxTools = source } = {},
) {
  const scope = await routedScope(source, route.controlSha, route.sourceSha, {
    syntax: true,
    syntaxTools,
  });
  must(
    JSON.stringify(scope) ===
      JSON.stringify(
        Object.fromEntries(
          Object.entries(route).filter(
            ([k]) =>
              k !== "authorization" &&
              k !== "runId" &&
              k !== "attempt" &&
              k !== "workflowSha",
          ),
        ),
      ),
    "Trusted route differs from uncredentialed checkout",
  );
  for (const step of route.authorization.chain || []) {
    const changes = await narrowPublicDelta(
      source,
      step.parent,
      step.sourceSha,
      syntaxTools,
    );
    must(
      JSON.stringify(changes) === JSON.stringify(step.changes),
      "Narrow syntax proof differs",
    );
  }
  return scope;
}
export async function docsContinuity(
  source,
  productionSha,
  parentSha,
  restRead,
  graphRead,
  checkCI,
  { allowPublic = false } = {},
) {
  let current = parentSha;
  const chain = [];
  for (let n = 0; n <= 64; n++) {
    if (current === productionSha) return chain;
    must(n < 64, "Unpublished documentation chain exceeds bound");
    const parents = git(source, ["show", "-s", "--format=%P", current]).split(
      " ",
    );
    must(
      parents.length === 1 || parents.length === 2,
      "Unsupported unpublished main source",
    );
    const paths = changedPaths(source, parents[0], current);
    if (allowPublic && paths.length && paths.every((x) => publicPath(x.path))) {
      // The latest source's exact full-tree review or syntactically proved narrow chain covers these public bytes.
      chain.push({
        sourceSha: current,
        baselineSha: parents[0],
        coveredPublicAncestor: true,
      });
      current = parents[0];
      continue;
    }
    must(
      parents.length === 2,
      "Unpublished documentation requires merged-PR identity",
    );
    const proof = protectedScopeAtRef(source, parents[0], current);
    must(
      proof.kind === "reader-documentation",
      "Unpublished non-documentation change before release",
    );
    const authorization = await publicReviewEvidence(
      current,
      restRead,
      graphRead,
    );
    must(
      authorization &&
        authorization.reviewedHead === parents[1] &&
        authorization.reviewedTree === proof.sourceTree,
      "Unpublished documentation lacks exact review",
    );
    await checkCI(current);
    chain.push({ sourceSha: current, baselineSha: parents[0], authorization });
    current = parents[0];
  }
  throw Error("Documentation continuity incomplete");
}
function protectedScopeAtRef(source, baseline, selected) {
  // No checkout mutation: validators use immutable Git blobs and only the source argument's HEAD check needs a view.
  const paths = changedPaths(source, baseline, selected);
  must(
    paths.every((x) => x.before && x.after && readerDocuments.has(x.path)),
    "Not a documentation-only ancestry step",
  );
  const inventory = treeInventory(source, selected),
    app = read(source, selected, "src/App.tsx");
  for (const { path } of paths)
    readerLinkDelta(
      path,
      read(source, baseline, path),
      read(source, selected, path),
      (name) => inventory.has(name),
      app,
    );
  return {
    kind: "reader-documentation",
    sourceTree: git(source, ["rev-parse", selected + "^{tree}"]),
    paths,
  };
}
