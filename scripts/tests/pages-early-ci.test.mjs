import { test } from "node:test";
import { URL } from "node:url";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ordinaryCI } from "../pages-release-baseline.mjs";
import { priorWriterGuard } from "../pages-auto-release.mjs";

test("Ordinary checks finish before preview credentials and remain mandatory inside the writer", () => {
  const flow = readFileSync(
    new URL(
      "../../.github/workflows/repformed-auto-pages.yml",
      import.meta.url,
    ),
    "utf8",
  );
  const gate = flow.indexOf("      - name: Verify first-attempt CI");
  const write = flow.indexOf(
    "      - name: Capture fresh baseline and upload verified public preview",
  );
  assert.ok(gate > 0 && write > gate);
  const step = flow.slice(gate, write);
  assert.match(step, /check-ci source route\/route.json/);
  assert.doesNotMatch(
    step,
    /secrets\.|CLOUDFLARE|PAGES_CLI|continue-on-error|always\(/,
  );
  const credential = flow.slice(write, flow.indexOf("      - uses:", write));
  assert.match(credential, /CLOUDFLARE_API_TOKEN/);
  assert.doesNotMatch(credential, /continue-on-error|\bif:/);
  const code = readFileSync(
    new URL("../pages-routed-release.mjs", import.meta.url),
    "utf8",
  );
  assert.match(
    code,
    /command === "check-ci"[\s\S]*?!env.CLOUDFLARE_API_TOKEN[\s\S]*?await ordinaryCI\(env.GITHUB_SHA/,
  );
  assert.match(
    code,
    /await ordinaryCI\(env.GITHUB_SHA, gh\(env\), \{ wait: true, attempts: 16 \}\);\s*await routedProviderOperation\(/,
  );
});
test("A failed initial run or a green rerun blocks before credentials. Only an explicitly skipped provider step clears the normal check", async () => {
  const base = {
    head_sha: "c".repeat(40),
    event: "push",
    status: "completed",
    path: ".github/workflows/checks.yml",
    repository: { id: 1430113496 },
  };
  for (const [run_attempt, conclusion] of [
    [1, "failure"],
    [2, "success"],
  ]) {
    await assert.rejects(
      ordinaryCI(
        base.head_sha,
        async () => ({ workflow_runs: [{ ...base, run_attempt, conclusion }] }),
        { wait: true, attempts: 1 },
      ),
      /first-attempt/,
    );
  }
  const prior = (conclusion) =>
    priorWriterGuard([
      {
        name: "Preview exact public artifact",
        conclusion: "failure",
        steps: [
          {
            name: "Capture fresh baseline and upload verified public preview",
            conclusion,
          },
        ],
      },
    ]);
  assert.doesNotThrow(() => prior("skipped"));
  for (const result of ["failure", "cancelled", null, undefined])
    assert.throws(() => prior(result), /unresolved/);
});
