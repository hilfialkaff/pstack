import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(process.cwd());
const checkOnly = process.argv.includes("--check");
const overlays = [
  {
    file: "skills/poteto-mode/SKILL.md",
    anchor: "- Long or unattended work → **show-me-your-work**.",
    separator: "\n",
    content: "- Sensitive diff → before opening a PR, run [security-review](../security-review/SKILL.md) when changed code or config touches authentication, authorization, payments, external APIs, webhooks, database queries, user input, secrets, PII, deserialization, or dependencies.",
  },
  {
    file: "skills/poteto-mode/playbooks/opening-a-pr.md",
    anchor: "Work from a git worktree off trunk, and keep unrelated work out of it. Rebase into small, landable commits. Run `/deslop` from `cursor-team-kit` over the diff before commit.",
    separator: "\n\n",
    content: "Before opening a PR, inspect the final diff. If changed code or config touches authentication, authorization, payments, external APIs, webhooks, database queries, user input, secrets, PII, deserialization, or dependencies, run [security-review](../../security-review/SKILL.md) against the final diff. Include its result under `## Verification`. Do not claim a clean review when the skill reports a coverage gap.",
  },
];

const missing = [];
const changed = [];
for (const overlay of overlays) {
  const path = resolve(root, overlay.file);
  const source = readFileSync(path, "utf8");
  const count = source.split(overlay.content).length - 1;
  if (count > 1) throw new Error(`${overlay.file} contains the overlay more than once`);
  if (count === 1) continue;

  if (checkOnly) {
    missing.push(overlay.file);
    continue;
  }

  const anchorCount = source.split(overlay.anchor).length - 1;
  if (anchorCount !== 1) {
    throw new Error(`${overlay.file} expected one overlay anchor, found ${anchorCount}`);
  }
  const anchorEnd = source.indexOf(overlay.anchor) + overlay.anchor.length;
  writeFileSync(path, source.slice(0, anchorEnd) + overlay.separator + overlay.content + source.slice(anchorEnd));
  changed.push(overlay.file);
}

if (missing.length > 0) {
  process.stderr.write(`Playbook overlays are missing:\n${missing.map((path) => `- ${path}`).join("\n")}\n`);
  process.exitCode = 1;
} else if (checkOnly) {
  process.stdout.write(`PASS: ${overlays.length} playbook overlay(s) are present\n`);
} else {
  process.stdout.write(`Applied ${changed.length} playbook overlay(s)\n`);
}
