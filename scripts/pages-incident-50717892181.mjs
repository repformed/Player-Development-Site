// This proof concerns one already inspected failure. It is never an authorization
// to rerun it or to publish its source. The normal review and CI gates still apply.
import { execFileSync } from "node:child_process";
import { must } from "./pages-auto-scope.mjs";
export const incident = Object.freeze({
  run: 50717892181,
  job: 156509451919,
  failed: "767ad78951504a5991462bfe619b8459837d73c2",
  tree: "c1a96a9864bf76117608b56f5a393aeab881d954",
  head: "7eb1712603f91909ef7f3f3b07d62f567c370865",
  live: "138e9d2bcda4d82dd8b0bc1014ef9dd993b5ef13",
  deployment: "a1973226-c9f8-477c-b4d8-4bd59cf6bd51",
  producer: 50715274426,
});
const i = incident;
function runIdentity(run, sha, result) {
  return (
    run?.head_sha === sha &&
    run.event === "push" &&
    run.head_branch === "main" &&
    run.repository?.id === 1430113496 &&
    run.run_attempt === 1 &&
    run.path === ".github/workflows/repformed-auto-pages.yml" &&
    run.status === "completed" &&
    run.conclusion === result
  );
}
export function inspectFailedAttempt(run, inventory) {
  must(
    run.id === i.run &&
      runIdentity(run, i.failed, "failure") &&
      inventory.total_count === 9 &&
      inventory.jobs?.length === 9,
    "Original failed run or job inventory differs",
  );
  const jobs = inventory.jobs;
  const preview = jobs.find((j) => j.id === i.job);
  const step = preview?.steps?.filter(
    (s) =>
      s.name === "Capture fresh baseline and upload verified public preview",
  );
  must(
    preview?.name === "Preview exact public artifact" &&
      preview.run_id === i.run &&
      preview.conclusion === "failure" &&
      step?.length === 1 &&
      step[0].number === 9 &&
      step[0].conclusion === "failure" &&
      preview.steps.filter((s) => s.conclusion !== "success").length === 1 &&
      jobs.some((j) => j.id === 156503295219 && j.conclusion === "success") &&
      jobs.some((j) => j.id === 156509640835 && j.conclusion === "skipped") &&
      jobs.some((j) => j.id === 156509641201 && j.conclusion === "skipped") &&
      jobs.every(
        (j) =>
          j.run_id === i.run &&
          (j === preview || ["success", "skipped"].includes(j.conclusion)),
      ),
    "Original preview, verification or promotion outcome differs",
  );
  return preview;
}
export function verifyRecoveryBase(source, route, identity) {
  const git = (...args) =>
    execFileSync("git", args, { cwd: source, encoding: "utf8" }).trim();
  must(
    identity.deploymentId === i.deployment &&
      identity.sourceSha === i.live &&
      route.kind === "controller-bootstrap" &&
      route.baselineSha === i.failed &&
      route.parents.length === 2 &&
      route.parents[0] === i.failed &&
      route.sourceSha !== i.failed &&
      route.authorization?.reviewedHead === route.parents[1] &&
      route.authorization.reviewedTree === route.sourceTree &&
      git("show", "-s", "--format=%T %P", i.failed) ===
        [i.tree, i.live, i.head].join(" "),
    "Independent recovery merge or production ancestry differs",
  );
  const paths = git("diff", "--name-only", i.live, route.sourceSha).split("\n");
  const allowed = new Set([
    ".github/pages-release/INCIDENT-50717892181.md",
    ".github/workflows/repformed-auto-pages.yml",
    "scripts/pages-auto-release.mjs",
    "scripts/pages-routed-release.mjs",
    "scripts/pages-release-routing.mjs",
    "scripts/pages-incident-50717892181.mjs",
    "scripts/pages-public-inputs.mjs",
    "scripts/tests/pages-menu-transition.test.mjs",
    "scripts/tests/pages-early-ci.test.mjs",
    "scripts/tests/pages-incident.test.mjs",
  ]);
  must(
    paths.length === allowed.size && paths.every((p) => allowed.has(p)),
    "Recovery may not change application inputs or unrelated controls",
  );
}
async function artifact(read, run, id, name, digest) {
  const list = await read(
    "/actions/runs/" + run.id + "/artifacts?per_page=100",
  );
  const rows = list.artifacts.filter((a) => a.name === name);
  const a = rows[0];
  must(
    list.total_count === list.artifacts.length &&
      rows.length === 1 &&
      a.id === id &&
      a.expired === false &&
      a.workflow_run?.id === run.id &&
      a.workflow_run.head_sha === run.head_sha &&
      a.digest === "sha256:" + digest,
    "Missing or changed inspected proof archive",
  );
}
export async function verifyIncident(
  read,
  run,
  build,
  env,
  current,
  deployments,
  source,
) {
  const auth = build.authorization?.anchor ?? build.authorization;
  must(
    source &&
      build.sourceSha === env.GITHUB_SHA &&
      build.sourceSha !== i.failed &&
      env.GITHUB_RUN_ATTEMPT === "1" &&
      env.GITHUB_RUN_ID !== String(i.run) &&
      auth?.kind === "owner-attested-independent-agent" &&
      build.authorization.sourceSha === build.sourceSha &&
      auth.reviewedTree === auth.sourceTree,
    "Fresh independent merge evidence required for incident reconciliation",
  );
  must(
    !deployments.some(
      (d) =>
        d.deployment_trigger?.metadata?.branch === "review-" + i.run ||
        d.deployment_trigger?.metadata?.commit_hash === i.failed,
    ),
    "Deployment for failed run found",
  );
  const meta = current.deployment_trigger.metadata;
  if (
    (build.releaseKind ?? build.kind) === "controller-bootstrap" &&
    current.id === i.deployment
  ) {
    must(
      auth.sourceSha === env.GITHUB_SHA &&
        auth.reviewedTree === build.sourceTree &&
        meta.commit_hash === i.live &&
        meta.commit_dirty === false &&
        meta.branch === "main" &&
        meta.commit_message ===
          "Automatic verified public " + i.live + " run " + i.producer &&
        deployments.some((d) => d.id === i.deployment),
      "Production receipt changed",
    );
    const producer = await read("/actions/runs/" + i.producer);
    must(
      producer.id === i.producer && runIdentity(producer, i.live, "success"),
      "Unverified prior production",
    );
    await artifact(
      read,
      run,
      17403772969,
      "repformed-auto-preview-proof",
      "2f6da532aa358ab5ac6a5832d4f2b81891379dbf1dc48c6e525e63c88d72c2e2",
    );
    await artifact(
      read,
      producer,
      17402582690,
      "repformed-auto-production-proof",
      "889f8ac327edf6fbd9f37edc3d6f0288a1af1926e7ee5b1148f735e7299da92b",
    );
    return;
  }
  // Later releases must descend through a successful guarded reconciliation.
  // Do not rely on short-lived preview artifacts after this first recovery.
  const first = execFileSync(
    "git",
    [
      "rev-list",
      "--first-parent",
      "--reverse",
      i.failed + ".." + meta.commit_hash,
    ],
    { cwd: source, encoding: "utf8" },
  )
    .trim()
    .split("\n")[0];
  must(
    /^[a-f0-9]{40}$/.test(first) &&
      execFileSync("git", ["rev-parse", first + "^1"], {
        cwd: source,
        encoding: "utf8",
      }).trim() === i.failed,
    "Missing production recovery ancestor",
  );
  const receipts = deployments.filter(
    (d) =>
      d.environment === "production" &&
      d.latest_stage?.status === "success" &&
      d.deployment_trigger?.metadata?.commit_hash === first,
  );
  must(
    receipts.length === 1,
    "Missing or ambiguous production recovery receipt",
  );
  const m = receipts[0].deployment_trigger.metadata;
  const id = Number(m.commit_message?.split(" ").at(-1));
  must(
    Number.isSafeInteger(id) &&
      id > 0 &&
      m.branch === "main" &&
      m.commit_dirty === false &&
      m.commit_message === "Automatic verified public " + first + " run " + id,
    "Unbound recovery producer",
  );
  const producer = await read("/actions/runs/" + id);
  must(
    producer.id === id && runIdentity(producer, first, "success"),
    "Recovery did not succeed on its first attempt",
  );
}
