import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const root = resolve(process.cwd());
const sourceRoot = join(root, "custom-skills");
const checkOnly = process.argv.includes("--check");
const targets = ["skills", ".agents/skills"];
const supportFiles = [
  {
    source: "agents/comment-sicko.md",
    targets: ["skills/no-comments/agents/comment-sicko.md"],
  },
];

if (!existsSync(sourceRoot)) throw new Error("custom-skills/ does not exist");

function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Symlink is not allowed: ${path}`);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

function validateSkill(name, directory) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) {
    throw new Error(`Invalid custom skill name: ${name}`);
  }

  const skillPath = join(directory, "SKILL.md");
  const skill = readFileSync(skillPath, "utf8");
  const frontmatter = skill.match(/^---\r?\n([\s\S]*?)\r?\n---/m)?.[1];
  if (!frontmatter) throw new Error(`${relative(root, skillPath)} is missing YAML frontmatter`);

  const skillName = frontmatter.match(/^name:\s*([a-z0-9-]+)\s*$/m)?.[1];
  const description = frontmatter.match(/^description:\s*(.+)$/m)?.[1].trim();
  const invocation = frontmatter.match(/^disable-model-invocation:\s*(true|false)\s*$/m)?.[1];
  if (skillName !== name) throw new Error(`${relative(root, skillPath)} name must match ${name}`);
  if (!description || description.length > 1024) {
    throw new Error(`${relative(root, skillPath)} needs a description under 1024 characters`);
  }
  if (name === "security-review" && invocation !== "true") {
    throw new Error(`${relative(root, skillPath)} must set disable-model-invocation: true`);
  }

  const codexPath = join(directory, "agents", "openai.yaml");
  if (!existsSync(codexPath)) throw new Error(`${relative(root, directory)} needs agents/openai.yaml`);
  const codex = readFileSync(codexPath, "utf8");
  const codexFields = [
    /^interface:\s*$/m,
    /^  display_name:\s*\S/m,
    /^  short_description:\s*\S/m,
    /^  default_prompt:\s*\S/m,
    /^policy:\s*$/m,
    /^  allow_implicit_invocation:\s*false\s*$/m,
  ];
  if (codexFields.some((field) => !field.test(codex))) {
    throw new Error(`${relative(root, codexPath)} is missing Codex interface or invocation metadata`);
  }

  return filesUnder(directory);
}

const skills = readdirSync(sourceRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({ name: entry.name, directory: join(sourceRoot, entry.name) }))
  .sort((a, b) => a.name.localeCompare(b.name));
if (skills.length === 0) throw new Error("custom-skills/ has no skill directories");

const drift = [];
let copied = 0;
for (const skill of skills) {
  const files = validateSkill(skill.name, skill.directory);
  for (const target of targets) {
    for (const sourcePath of files) {
      const relativePath = relative(skill.directory, sourcePath);
      const targetPath = join(root, target, skill.name, relativePath);
      if (checkOnly) {
        if (!existsSync(targetPath) || !readFileSync(sourcePath).equals(readFileSync(targetPath))) {
          drift.push(`${target}/${skill.name}/${relativePath}`);
        }
        continue;
      }
      mkdirSync(dirname(targetPath), { recursive: true });
      copyFileSync(sourcePath, targetPath);
      copied += 1;
    }
  }
}

for (const supportFile of supportFiles) {
  const sourcePath = join(root, supportFile.source);
  for (const target of supportFile.targets) {
    const targetPath = join(root, target);
    if (checkOnly) {
      if (!existsSync(targetPath) || !readFileSync(sourcePath).equals(readFileSync(targetPath))) {
        drift.push(target);
      }
      continue;
    }
    mkdirSync(dirname(targetPath), { recursive: true });
    copyFileSync(sourcePath, targetPath);
    copied += 1;
  }
}

if (drift.length > 0) {
  process.stderr.write(`Custom skill targets are out of date:\n${drift.map((path) => `- ${path}`).join("\n")}\n`);
  process.exitCode = 1;
} else if (checkOnly) {
  process.stdout.write(`PASS: ${skills.length} custom skill(s) and ${supportFiles.length} support file(s) are compiled\n`);
} else {
  process.stdout.write(`Compiled ${copied} file(s) from ${skills.length} custom skill(s) and ${supportFiles.length} support file(s)\n`);
}
