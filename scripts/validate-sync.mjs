import { spawnSync } from "node:child_process";

const root = process.cwd();
const checks = [
  ["custom skill targets", process.execPath, ["scripts/compile-custom-skills.mjs", "--check"]],
  ["model-neutral instructions", process.execPath, ["scripts/apply-model-agnostic.mjs", "--check"]],
  ["playbook overlays", process.execPath, ["scripts/apply-playbook-overlays.mjs", "--check"]],
  ["upstream sync behavior", "bash", ["scripts/test-sync-upstream.sh"]],
  ["sync shell syntax", "bash", ["-n", "scripts/sync-upstream.sh", "scripts/test-sync-upstream.sh", "scripts/prepare-upstream-sync.sh", "scripts/test-prepare-upstream-sync.sh"]],
];

for (const path of [
  "scripts/compile-custom-skills.mjs",
  "scripts/apply-model-agnostic.mjs",
  "scripts/apply-playbook-overlays.mjs",
  "scripts/check-sync-tokens.mjs",
  "scripts/compile-upstream-harness.mjs",
  "scripts/validate-sync.mjs",
]) {
  checks.push([`Node syntax ${path}`, process.execPath, ["--check", path]]);
}

const actionlint = spawnSync("actionlint", [".github/workflows/sync-upstream.yml"], { cwd: root, encoding: "utf8" });
if (!actionlint.error) {
  checks.push(["workflow actionlint", "actionlint", [".github/workflows/sync-upstream.yml"]]);
} else {
  const go = spawnSync("go", ["version"], { encoding: "utf8" });
  if (go.status === 0) {
    checks.push(["workflow actionlint", "go", [
      "run",
      "github.com/rhysd/actionlint/cmd/actionlint@v1.7.7",
      ".github/workflows/sync-upstream.yml",
    ]]);
  } else {
    checks.push(["workflow YAML syntax", "ruby", [
      "-ryaml",
      "-e",
      "YAML.parse_file(ARGV.fetch(0))",
      ".github/workflows/sync-upstream.yml",
    ]]);
  }
}

if (process.env.CURSOR_PLUGINS_ROOT) {
  checks.push(["generated Claude Code harness", process.execPath, [
    "scripts/compile-upstream-harness.mjs",
    process.env.CURSOR_PLUGINS_ROOT,
  ]]);
}

let failed = false;
for (const [label, command, args] of checks) {
  const result = spawnSync(command, args, { cwd: root, encoding: "utf8" });
  if (result.status === 0) {
    process.stdout.write(`PASS: ${label}\n`);
    continue;
  }
  failed = true;
  process.stderr.write(`FAIL: ${label}\n${result.stdout}${result.stderr}`);
}

if (failed) process.exitCode = 1;
