import { test } from "node:test";
import assert from "node:assert/strict";
import {
  incident as i,
  inspectFailedAttempt,
  verifyIncident,
} from "../pages-incident-50717892181.mjs";
import { priorWriterGuard } from "../pages-auto-release.mjs";
function record(id, head_sha, conclusion) {
  return {
    id,
    head_sha,
    conclusion,
    run_attempt: 1,
    event: "push",
    head_branch: "main",
    status: "completed",
    path: ".github/workflows/repformed-auto-pages.yml",
    repository: { id: 1430113496 },
  };
}
const run = record(i.run, i.failed, "failure");
const preview = {
  name: "Preview exact public artifact",
  id: i.job,
  run_id: i.run,
  conclusion: "failure",
  steps: [
    {
      name: "Capture fresh baseline and upload verified public preview",
      number: 9,
      conclusion: "failure",
    },
  ],
};
const inventory = {
  total_count: 9,
  jobs: [
    preview,
    ...[156503295219, 156509640835, 156509641201, 1, 2, 3, 4, 5].map((id) => ({
      id,
      run_id: i.run,
      conclusion: [156509640835, 156509641201].includes(id)
        ? "skipped"
        : "success",
    })),
  ],
};
test("A failed writer remains blocked by default. Only the exact incident can enter reconciliation", () => {
  assert.throws(() => priorWriterGuard(inventory.jobs), /unresolved/);
  assert.equal(inspectFailedAttempt(run, inventory), preview);
  for (const change of [
    { id: 0 },
    { head_sha: i.live },
    { run_attempt: 2 },
    { repository: { id: 4 } },
    { conclusion: "cancelled" },
  ])
    assert.throws(() => inspectFailedAttempt({ ...run, ...change }, inventory));
  for (const change of [
    { id: 0 },
    { steps: [] },
    { steps: [{ ...preview.steps[0], number: 8 }] },
    { conclusion: "skipped" },
    { run_id: 1 },
  ])
    assert.throws(() =>
      inspectFailedAttempt(run, {
        ...inventory,
        jobs: [{ ...preview, ...change }, ...inventory.jobs.slice(1)],
      }),
    );
  assert.throws(() =>
    inspectFailedAttempt(run, { ...inventory, jobs: inventory.jobs.slice(1) }),
  );
  assert.throws(() =>
    inspectFailedAttempt(run, {
      ...inventory,
      jobs: inventory.jobs.map((j) =>
        j.id === 156509641201 ? { ...j, conclusion: "success" } : j,
      ),
    }),
  );
});
const sha = "a".repeat(40),
  tree = "b".repeat(40);
const env = {
  GITHUB_SHA: sha,
  GITHUB_RUN_ID: "99999999999",
  GITHUB_RUN_ATTEMPT: "1",
};
const build = {
  kind: "controller-bootstrap",
  sourceSha: sha,
  sourceTree: tree,
  authorization: {
    kind: "owner-attested-independent-agent",
    sourceSha: sha,
    sourceTree: tree,
    reviewedTree: tree,
  },
};
const current = {
  id: i.deployment,
  deployment_trigger: {
    metadata: {
      branch: "main",
      commit_dirty: false,
      commit_hash: i.live,
      commit_message:
        "Automatic verified public " + i.live + " run " + i.producer,
    },
  },
};
function evidence(path) {
  if (path === "/actions/runs/" + i.producer)
    return record(i.producer, i.live, "success");
  const failed = path === "/actions/runs/" + i.run + "/artifacts?per_page=100";
  if (!failed)
    assert.equal(
      path,
      "/actions/runs/" + i.producer + "/artifacts?per_page=100",
    );
  return {
    total_count: 1,
    artifacts: [
      {
        id: failed ? 17403772969 : 17402582690,
        expired: false,
        name: failed
          ? "repformed-auto-preview-proof"
          : "repformed-auto-production-proof",
        digest:
          "sha256:" +
          (failed
            ? "2f6da532aa358ab5ac6a5832d4f2b81891379dbf1dc48c6e525e63c88d72c2e2"
            : "889f8ac327edf6fbd9f37edc3d6f0288a1af1926e7ee5b1148f735e7299da92b"),
        workflow_run: failed ? run : record(i.producer, i.live, "success"),
      },
    ],
  };
}
test("Recovery requires both inspected proofs, unchanged production and an independent new merge", async () => {
  const check = (read = evidence, b = build, e = env, ds = [current]) =>
    verifyIncident(read, run, b, e, current, ds, ".");
  await check();
  for (const change of [
    { expired: true },
    { id: 1 },
    { digest: "sha256:0" },
    { workflow_run: {} },
  ])
    for (const id of [i.run, i.producer])
      await assert.rejects(
        check((path) => {
          const r = evidence(path);
          if (r.artifacts && path.includes(String(id)))
            Object.assign(r.artifacts[0], change);
          return r;
        }),
      );
  for (const metadata of [
    { branch: "review-" + i.run },
    { commit_hash: i.failed },
  ])
    await assert.rejects(
      check(evidence, build, env, [
        current,
        { deployment_trigger: { metadata } },
      ]),
    );
  await assert.rejects(check(evidence, build, env, []));
  await assert.rejects(check(evidence, { ...build, authorization: null }));
  await assert.rejects(
    check(evidence, build, { ...env, GITHUB_RUN_ATTEMPT: "2" }),
  );
  await assert.rejects(
    check(evidence, build, { ...env, GITHUB_SHA: i.failed }),
  );
});
