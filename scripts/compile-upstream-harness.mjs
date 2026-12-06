import { cpSync, existsSync, realpathSync, rmSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const sourceRoot = realpathSync(process.cwd());
const pluginRootArg = process.argv[2] ?? process.env.CURSOR_PLUGINS_ROOT;
if (!pluginRootArg) throw new Error("Pass a temporary cursor/plugins checkout path");
const pluginRoot = realpathSync(pluginRootArg);
const pstackRoot = join(pluginRoot, "pstack");
const generator = join(pluginRoot, "scripts", "generate-pstack-harness-trees.mjs");
const tempRoot = realpathSync(process.env.RUNNER_TEMP ?? tmpdir());

if (pluginRoot !== tempRoot && !pluginRoot.startsWith(`${tempRoot}${sep}`)) {
  throw new Error("Harness compilation only accepts a cursor/plugins checkout under the system temp directory");
}
if (pstackRoot === sourceRoot || pstackRoot.startsWith(`${sourceRoot}${sep}`) || sourceRoot.startsWith(`${pstackRoot}${sep}`)) {
  throw new Error("Harness source and destination trees must not overlap");
}
if (!existsSync(join(pluginRoot, ".git")) || !existsSync(generator)) {
  throw new Error(`${pluginRoot} is not a cursor/plugins checkout with the harness compiler`);
}

const remote = spawnSync("git", ["-C", pluginRoot, "remote", "get-url", "origin"], { encoding: "utf8" });
if (remote.status !== 0 || !/(?:^|[/:])cursor\/plugins(?:\.git)?\s*$/i.test(remote.stdout.trim())) {
  throw new Error("The temporary checkout origin must be cursor/plugins");
}

rmSync(pstackRoot, { recursive: true, force: true });
cpSync(sourceRoot, pstackRoot, {
  recursive: true,
  filter(source) {
    const path = relative(sourceRoot, source);
    if (!path) return true;
    const first = path.split(sep)[0];
    return ![".agents", ".audit", ".git", "node_modules"].includes(first);
  },
});

for (const args of [[generator], [generator, "--check"]]) {
  const result = spawnSync(process.execPath, args, { cwd: pluginRoot, encoding: "utf8" });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status !== 0) throw new Error(`Harness compiler exited ${result.status}`);
}

const compiledSkill = join(pluginRoot, "harness/pstack/claude-code/skills/security-review/SKILL.md");
const compiledCodexMetadata = join(pluginRoot, "harness/pstack/claude-code/skills/security-review/agents/openai.yaml");
if (!existsSync(compiledSkill) || !existsSync(compiledCodexMetadata)) {
  throw new Error("Generated Claude Code target does not contain the security-review skill metadata");
}

process.stdout.write("PASS: Claude Code harness target includes security-review and its metadata\n");
