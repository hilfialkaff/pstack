import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(name);
  return index === -1 ? fallback : args[index + 1];
}

const base = option("--base", "origin/main");
const head = option("--head", "origin/upstream");
const worktree = args.includes("--worktree");
const patterns = [
  ["provider model slug", /\bclaude-(?!code\b|plugin\b|plugins\b)[a-z0-9.-]+|\bgemini-\d[a-z0-9.-]*|\bgrok-[a-z0-9.-]*/gi],
  ["provider effort suffix", /\b(?:xhigh|high|medium|low)-fast\b/gi],
  ["provider-specific default", /\b(?:Opus \d|Fable \d|Gemini \d+(?: Neon)?)\b/gi],
  ["platform-specific instruction", /\b(?:Cursor-only|Cursor-specific|Claude-only|Claude-specific|Claude Code only)\b|\.cursor\/(?:rules|plugins)/gi],
  ["Cursor model configuration path", /~\/\.cursor\/(?:rules|plugins)|pstack-models\.mdc/gi],
];

const diffArgs = [
  "diff",
  "--no-ext-diff",
  "--unified=0",
];
if (worktree) diffArgs.push(base);
else diffArgs.push(`${base}...${head}`);
diffArgs.push("--", "skills", "docs");

const result = spawnSync("git", diffArgs, { encoding: "utf8" });
if (result.status !== 0) {
  process.stderr.write(result.stderr || `git diff exited ${result.status}\n`);
  process.exit(result.status ?? 1);
}

const hits = [];
let file = "";
let lineNumber = 0;
for (const line of result.stdout.split(/\r?\n/)) {
  if (line.startsWith("+++ b/")) {
    file = line.slice(6);
    continue;
  }
  if (line.startsWith("@@")) {
    lineNumber = Number(line.match(/\+(\d+)/)?.[1] ?? 0);
    continue;
  }
  if (line.startsWith("+") && !line.startsWith("+++")) {
    const added = line.slice(1);
    for (const [label, pattern] of patterns) {
      for (const match of added.matchAll(pattern)) {
        hits.push(`${file}:${lineNumber}: ${label} ${JSON.stringify(match[0])}: ${added.trim()}`);
      }
    }
    lineNumber += 1;
  } else if (line.startsWith(" ")) {
    lineNumber += 1;
  }
}

if (hits.length > 0) {
  process.stdout.write(`${hits.join("\n")}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS: no new Cursor/Claude-specific tokens in ${worktree ? `${base} to worktree` : `${base}...${head}`}\n`);
}
