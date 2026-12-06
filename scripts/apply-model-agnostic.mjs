import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const args = new Set(process.argv.slice(2));
const mode = args.has("--check") ? "check" : args.has("--dry-run") ? "dry-run" : "apply";
const scope = process.argv.includes("--scope")
  ? process.argv[process.argv.indexOf("--scope") + 1]
  : "all";
const root = resolve(process.cwd());

if (!["all", "skills", "docs"].includes(scope)) {
  throw new Error(`Unknown scope: ${scope}`);
}

if (args.has("--validate-config")) {
  const index = process.argv.indexOf("--validate-config");
  const configuredPath = process.argv[index + 1];
  const configPath = configuredPath && !configuredPath.startsWith("--")
    ? resolve(configuredPath)
    : join(homedir(), ".agents/pstack-models.md");
  const configText = configuredPath === "-"
    ? readFileSync(0, "utf8")
    : readFileSync(configPath, "utf8");
  const values = new Map();
  const tiers = ["deep-code", "fast-verify", "judgment-prose", "swarm-worker", "review-panel"];

  for (const line of configText.split(/\r?\n/)) {
    const valueLine = line.trim();
    if (!valueLine || valueLine.startsWith("#")) continue;
    const separator = valueLine.indexOf(":");
    if (separator < 1) throw new Error(`Invalid config line: ${line}`);
    const tier = valueLine.slice(0, separator).trim();
    const value = valueLine.slice(separator + 1).trim();
    if (!tiers.includes(tier)) throw new Error(`Unknown model tier: ${tier}`);
    if (values.has(tier)) throw new Error(`Duplicate model tier: ${tier}`);
    if (!value) throw new Error(`Missing value for ${tier}`);
    values.set(tier, value);
  }

  for (const tier of tiers) {
    if (!values.has(tier)) throw new Error(`Missing model tier: ${tier}`);
    const entries = values.get(tier).split(",").map((entry) => entry.trim());
    if (entries.some((entry) => !entry)) throw new Error(`Empty model entry in ${tier}`);
    if (tier !== "review-panel" && entries.length !== 1) {
      throw new Error(`${tier} accepts exactly one model`);
    }
    if (entries.some((entry) => entry !== "inherit-parent" && !/^[^/\s,]+\/.+$/u.test(entry))) {
      throw new Error(`Expected inherit-parent or provider/model-id in ${tier}`);
    }
  }

  process.stdout.write(`PASS: ${configuredPath === "-" ? "input" : configPath} has five valid model tiers\n`);
  process.exit(0);
}

const setupSteps = `## Steps

### 1. Detect available models and providers

List the provider and model identifiers the current agent tool can use. Use its model list or tool schema when available. If the tool does not expose a list, ask the user for provider/model identifiers they can use. Do not invent identifiers.

For each identifier, record the provider and the exact model identifier accepted by the current harness. Do not infer a provider from a model name.

### 2. Read the current configuration

Read __BT__~/.agents/pstack-models.md__BT__ when it exists. Keep its current values unless the user changes them. If it does not exist, start with __BT__inherit-parent__BT__ for every tier.

The configuration has five capability tiers:

| Tier | Use |
| --- | --- |
| __BT__deep-code__BT__ | Code implementation and debugging |
| __BT__fast-verify__BT__ | Verification work where a fast model is useful |
| __BT__judgment-prose__BT__ | Review, judgment, and writing |
| __BT__swarm-worker__BT__ | Default model for routine parallel workers |
| __BT__review-panel__BT__ | Candidate, adversary, and cross-judge panels |

### 3. Choose models and providers

Ask whether the user wants one model for every tier or separate choices per tier. For a single-model setup, use that provider/model identifier for all five tiers. Otherwise, ask for one provider/model identifier for each of the first four tiers and one or more for __BT__review-panel__BT__.

Offer __BT__inherit-parent__BT__ for every tier. It means omit the model field so the worker uses the current session model. The default for every tier is __BT__inherit-parent__BT__.

For a multi-provider panel, ask which providers the user wants represented. Store one __BT__provider/model-id__BT__ entry per panel member, separated by commas. A one-entry panel is valid. Repeat that entry when a workflow needs more than one candidate from the same model.

### 4. Validate the choices

Check every provider/model identifier against the available identifiers or the user's confirmed list. Check that each selected provider is supported by the current harness. Do not replace an unavailable choice with a model from another provider. Ask for a replacement or use __BT__inherit-parent__BT__.

When the user requests a multi-provider panel, check that its entries name at least two distinct providers. If the parent provider is known, cross-judge selection must use a configured panel entry from another provider. If no such entry exists, the workflow skips the cross-judge and says why.

### 5. Show the proposed configuration

Show all five tiers and their provider/model identifiers. Mark __BT__inherit-parent__BT__ as the current-session model. List any configured panel entries that cannot run in this harness. Ask the user to accept the configuration or name changes.

### 6. Dry-run the output

Render the complete file before writing it. Check that it has each tier exactly once, that every value is __BT__inherit-parent__BT__ or a confirmed provider/model identifier, and that a panel has no empty entries. When the user asks for a dry run, show this output and stop without writing.

### 7. Write the configuration

Write __BT__~/.agents/pstack-models.md__BT__ with the five tier entries shown below. Replace the whole file so reruns produce the same format. Keep provider/model identifiers unchanged. The active harness maps each identifier to the model fields its agent tool accepts.

__FENCE__md
# pstack model configuration
# Values are provider/model identifiers confirmed for the current agent tool.
# inherit-parent omits the model field and uses the current session model.
deep-code: inherit-parent
fast-verify: inherit-parent
judgment-prose: inherit-parent
swarm-worker: inherit-parent
review-panel: inherit-parent
__FENCE__

### 8. Confirm

Tell the user that the configuration was written. Tell them the pstack skills read it when they run. Rerunning this skill updates it.

`;

const modelPolicy = `**Subagent calls.** Use __BT__run_in_background: true__BT__, readonly mode for read-only work, and file pointers instead of inlining file contents. Apply these defaults to Project workers too.

**Model choices.** Read __BT__~/.agents/pstack-models.md__BT__ when assigning a model. The file maps five capability tiers to provider/model identifiers. Every tier defaults to __BT__inherit-parent__BT__, which means omit the Task __BT__model__BT__ field and use the current session model. The tiers are __BT__deep-code__BT__ for code work, __BT__fast-verify__BT__ for verification, __BT__judgment-prose__BT__ for judgment and writing, __BT__swarm-worker__BT__ for routine parallel workers, and __BT__review-panel__BT__ for candidate and review panels. A missing file or tier also means __BT__inherit-parent__BT__.

Map configured provider/model identifiers through the current harness. Never invent a model identifier or substitute a different provider when a configured model is rejected. Use the parent model only when the workflow can still meet its contract, and report the substitution.

The __BT__review-panel__BT__ value is one provider/model identifier or a comma-separated list. Each entry is one panel seat. Repeat an entry when a workflow needs more candidates than configured models. Select a cross-judge only from a configured provider different from the parent's provider. If the parent provider is unknown or no such entry is configured, skip the cross-judge and say so.

Use __BT__fast-verify__BT__ for verification delegates. Use __BT__swarm-worker__BT__ for ordinary swarm workers unless a task needs another tier. Use __BT__deep-code__BT__ for implementation playbooks and __BT__judgment-prose__BT__ for prose and judgment. If a workflow requests a model the harness cannot run, stop passing that identifier and report the limitation.

`;

const arenaRunners = `3. Read __BT__review-panel__BT__ from __BT__~/.agents/pstack-models.md__BT__. If the file or tier is missing, use __BT__inherit-parent__BT__. Each configured entry is a provider/model identifier and provides one candidate seat. Repeat an entry when the task needs more candidates than configured models. For __BT__inherit-parent__BT__, omit __BT__model__BT__ and spawn a general-purpose agent. If the tool rejects a configured model, do not substitute a different provider; use the parent model only if the task still meets its contract, and say so. The provider is the segment before __BT__/__BT__ in the canonical identifier. Pick each subagent's reasoning level for the job, per the Subagents section of the __BT__poteto-mode__BT__ skill.

`;

const arenaJudge = `After all Phase B candidates complete, read __BT__review-panel__BT__ from __BT__~/.agents/pstack-models.md__BT__ and choose the first configured model from a provider different from the parent's. Do not infer providers from model names. If the parent provider is unknown or no different provider is configured, skip the judge and report why. If the selected model is rejected, skip the judge rather than substituting another provider. While you read in Phase D, the judge scores each candidate, by path label, on each rubric criterion and recommends a base.

`;

const replacements = new Map([
  ["skills/setup-pstack/SKILL.md", (text) => replaceBetween(
    text
      .replace("description: Configure which models pstack uses per role and at what reasoning budget. Detects your available models and writes an always-applied rule that overrides the skill defaults. Use for /setup-pstack, \"configure pstack models\", \"pstack budget\", or changing pstack's model choices.", "description: Configure provider/model choices for pstack capability tiers in ~/.agents/pstack-models.md. Use for /setup-pstack or changing pstack's model providers.")
      .replace("Write `~/.cursor/rules/pstack-models.mdc`, an always-applied rule that sets pstack's model per role.", "Write `~/.agents/pstack-models.md`, the single user configuration for pstack model providers and capability tiers."),
    "## Steps",
    ["### 7. Offer a verification skill (optional)", "### 9. Offer a verification skill (optional)"],
    setupSteps,
  ).replace("### 7. Offer a verification skill (optional)", "### 9. Offer a verification skill (optional)")
    .replace("### 8. Offer a formal verification skill (optional)", "### 10. Offer a formal verification skill (optional)")],
  ["skills/poteto-mode/SKILL.md", (text) => replaceModelPolicy(text)
    .replace("A second opinion is the same prompt on another vendor's model.", "A second opinion uses a configured `review-panel` model from another provider when available. If none is configured, report that the second opinion is unavailable.")],
  ["skills/arena/SKILL.md", (text) => replaceBetween(text, "3. Pick the runners from", "4. Give each candidate", arenaRunners)],
  ["skills/arena/SKILL.md#judge", (text) => replaceBetween(text, "After all Phase B candidates complete, spawn one readonly judge", "## Phase D: Pick a base", arenaJudge)],
  ["skills/swarm/SKILL.md", (text) => replaceBetween(text, "3. Pick the worker model from", "4. Give each worker", `3. Read __BT__swarm-worker__BT__ from __BT__~/.agents/pstack-models.md__BT__. If the file or tier is missing, use __BT__inherit-parent__BT__. For __BT__inherit-parent__BT__, omit __BT__model__BT__ so workers run on the current session model. If the tool rejects a configured model, do not substitute a different provider; use the parent model only if the task still meets its contract, and say so. For verification work, use __BT__fast-verify__BT__. For a model race, name each provider/model identifier up front. Pick each subagent's reasoning level for the job, per the Subagents section of the __BT__poteto-mode__BT__ skill.\n\n`)
    .replace("left unset for `auto` or `inherit-parent`.", "left unset for `inherit-parent`.")],
  ["skills/interrogate/SKILL.md", (text) => text.replace("Read the `interrogate reviewers` line in place of `arena runners`.", "Use the configured `review-panel` entries for the adversaries.")],
  ["skills/show-me-your-work/SKILL.md", (text) => text
    .replace("Before handing back, spawn a subagent on another vendor's model than the one that did the work. Self-review is not a substitute. The subagent reads the audit trail and the run's transcript, then flags what the user should pay attention to. Not a redo of the work, a scan for what's suboptimal or risky. Pick each subagent's reasoning level for the job, per the Subagents section of the **poteto-mode** skill.", "Before handing back, read `review-panel` from `~/.agents/pstack-models.md`. When it has an entry from a provider different from the one that did the work, spawn one reviewer with that entry. The reviewer reads the audit trail and the run's transcript, then flags what the user should inspect. If no distinct provider is configured or the parent provider is unknown, skip this review and report that it was unavailable. Do not describe a same-provider review as cross-provider review.")
    .replace("Lead with the reviewer's model on its own line (`reviewed by <model>`), then list each flag pointing to specific rows or moments. \"No flags\" is a valid value. The model name is not.", "Lead with `reviewed by <provider/model>` when the configured cross-provider reviewer ran, then list each flag pointing to specific rows or moments. If it did not run, write `cross-provider review unavailable` on its own line and explain why. `No flags` is a valid value.")],
  ["skills/no-prose/SKILL.md", (text) => text.replace("Score with automated probe tests plus a separate judge model from another vendor, counterbalancing order for pairwise comparisons.", "Score with automated probe tests and a separate judge from a different configured `review-panel` provider when available. Otherwise, report that no cross-provider judge was configured. Counterbalance order for pairwise comparisons.")],
  ["skills/poteto-help/SKILL.md", (text) => text
    .replace("- No `~/.cursor/rules/pstack-models.mdc` means `/setup-pstack` hasn't run for this user, so every role uses its default model.", "- No `~/.agents/pstack-models.md` means `/setup-pstack` has not run for this user, so every capability tier uses `inherit-parent`.")
    .replace("When the model rule is missing and it matters, ask whether the user wants to pick a model for each role and a reasoning budget now. It matters when the user is new, the question is about setup or cost, or the answer depends on which models run. Ask at most once per chat.", "When the model configuration is missing and it matters, ask whether the user wants one model for every tier or separate provider/model choices now. It matters when the user is new, the question is about setup or cost, or the answer depends on which models run. Ask at most once per chat.")
    .replace("every role keeps its default model until they run `/setup-pstack`.", "every tier uses the current session model until they run `/setup-pstack`.")
    .replace("It asks for a reasoning budget, maps a model to each role, and writes a rule. The rule applies to new chats.", "It asks for a single model or per-tier provider/model choices, then writes `~/.agents/pstack-models.md`. Every tier defaults to the current session model.")
    .replace("Rerun `/setup-pstack` and pick a smaller budget or cheaper models. A role set to `auto` or `inherit-parent` runs on the chat's model, which saves tokens when the chat runs on Auto or a cheaper model.", "Rerun `/setup-pstack` and choose lower-cost models. A tier set to `inherit-parent` runs on the current chat model.")
    .replace("spawn Cursor subagents, some with per-role models", "spawn Cursor subagents using configured capability tiers")
    .replace("| Pick a model for each role and a reasoning budget |", "| Choose model providers for pstack tiers |")],
  ["skills/poteto-mode/playbooks/feature.md", (text) => text.replace("using your configured feature model (default `claude-opus-5-5-xhigh-fast`)", "using the `deep-code` tier")],
  ["skills/poteto-mode/playbooks/bug-fix.md", (text) => text.replace("using your configured bug-fix model (default `claude-opus-5-5-xhigh-fast`)", "using the `deep-code` tier")],
  ["skills/poteto-mode/playbooks/refactoring.md", (text) => text.replace("using your configured refactoring model (default `claude-opus-5-5-xhigh-fast`)", "using the `deep-code` tier")],
  ["skills/poteto-mode/playbooks/perf-issue.md", (text) => text.replace("using your configured perf-issue model (default `claude-opus-5-5-xhigh-fast`)", "using the `deep-code` tier")],
  ["skills/poteto-mode/playbooks/hillclimb.md", (text) => text.replace("using your configured hillclimb model (default `claude-opus-5-5-xhigh-fast`)", "using the `deep-code` tier")],
  ["skills/poteto-mode/playbooks/eval.md", (text) => text
    .replace("runs on `claude-opus-5-5-medium-fast`", "uses the `swarm-worker` tier")
    .replace("from a vendor other than yours, per the **arena** skill's Phase C (skip the judge when deterministic checks decide the outcome).", "from a provider different from the parent's using `review-panel`, per the **arena** skill's Phase C. Skip the judge when no configured provider differs or deterministic checks decide the outcome.")],
  ["agents/poteto-agent.md", (text) => text.replace(/^model: .*\n/m, "")],
  ["docs/harness/claude-code.md", (text) => replaceBetween(text.replace("| `.cursor/rules/*.mdc`, always-applied rules | `CLAUDE.md`, or `AGENTS.md` when no `CLAUDE.md` exists. Claude Code never reads `.mdc` files. The model rule is the exception. See Models. |", "| `.cursor/rules/*.mdc`, always-applied rules | `CLAUDE.md`, or `AGENTS.md` when no `CLAUDE.md` exists. Claude Code never reads `.mdc` files. |"), "## Models", "## Paths", `## Model configuration

All pstack model choices live in __BT__~/.agents/pstack-models.md__BT__. The file stores provider/model identifiers for the __BT__deep-code__BT__, __BT__fast-verify__BT__, __BT__judgment-prose__BT__, __BT__swarm-worker__BT__, and __BT__review-panel__BT__ tiers. A missing tier or __BT__inherit-parent__BT__ means omit __BT__model__BT__.

Before spawning an __BT__Agent__BT__, map a configured provider/model identifier to the model fields accepted by the current Claude Code tool schema. Pass an effort field only when the tool exposes one and the user selected it. If the tool cannot run the configured provider/model, do not guess or substitute another provider. Use the parent model only if the task still meets its contract, and report the limitation.

For a multi-provider panel, compare the provider part of each configured identifier. Choose a cross-judge only when the parent provider is known and a configured panel entry names a different provider. Otherwise skip the cross-judge and say why.

`)],
  ["docs/guide/01-setup.md", (text) => replaceBetween(text
    .replace("which writes its model rule to `~/.claude/rules/pstack-models.md`", "which writes its model configuration to `~/.agents/pstack-models.md`")
    .replace("After setup, start a new chat. The model rule applies to new sessions.", "The skills read this configuration when they run.")
    .replace("- Rerun `/setup-pstack` and pick a smaller reasoning budget or cheaper models. A strong model in the main chat with cheaper, faster models in the code roles is a good split.\n- Set a role to `auto` or `inherit-parent` so it runs on the chat's own model.", "- Rerun `/setup-pstack` and choose lower-cost models for the tiers that use them.\n- Set any tier to `inherit-parent` to use the current chat model."), "## Pick your models", "## Accept the verification offers, or don't", `## Pick your models

Run:

__FENCE__text
/setup-pstack
__FENCE__

[__BT__/setup-pstack__BT__](../../skills/setup-pstack/SKILL.md) asks which provider/model identifiers you want. You can use one model across every tier or choose each tier separately. A panel can use one model or models from several providers. It writes __BT__~/.agents/pstack-models.md__BT__.

Each tier defaults to __BT__inherit-parent__BT__, which means the agent uses the current session model. The five tiers are __BT__deep-code__BT__, __BT__fast-verify__BT__, __BT__judgment-prose__BT__, __BT__swarm-worker__BT__, and __BT__review-panel__BT__. The skills map tasks to those tiers, so you configure a capability once instead of assigning a model to every playbook role.

__BT__review-panel__BT__ accepts one provider/model identifier or a comma-separated list. Each entry is one panel seat. A cross-judge runs only when the configuration names a provider different from the parent's. If not, the workflow skips that judge and reports why.

To change models, rerun __BT__/setup-pstack__BT__ and edit the tiers you want to change. To restore a tier to the current session model, set it to __BT__inherit-parent__BT__.

`)],
  ["docs/guide/07-overnight.md", (text) => text.replace("Before the skill hands back its summary, it spawns a reviewer on a different model family to read the trail and the transcript, and the reply ends with an Attention section listing what deserves your scrutiny.", "Before the skill hands back its summary, it uses a configured `review-panel` model from a different provider to read the trail and transcript when available. If no distinct provider is configured, it reports that the review was unavailable. The reply ends with an Attention section listing what deserves your scrutiny.")],
  ["docs/guide/10-recipes-and-pitfalls.md", (text) => text.replace("- **Treating `auto` as a model slug.** `auto` and `inherit-parent` mean \"omit the model field so the subagent inherits the parent chat model.\" [Setup](./01-setup.md) covers the roles.", "- **Treating `inherit-parent` as a model identifier.** It means omit the model field so the subagent uses the current session model. [Setup](./01-setup.md) covers the tiers.")],
  ["README.md#setup", (text) => text
    .replace("1. run [`/setup-pstack`](./skills/setup-pstack/SKILL.md), pick a reasoning budget, and choose which models you want.", "1. run [`/setup-pstack`](./skills/setup-pstack/SKILL.md), then choose one model for every tier or separate provider/model identifiers by tier.")
    .replace("in claude code, `/pstack:setup-pstack` writes your model choices to `~/.claude/rules/pstack-models.md`", "in claude code, `/pstack:setup-pstack` writes your model choices to `~/.agents/pstack-models.md`")
    .replace("that's it. the other skills are situational, and the mode skill uses them for you as needed. out of the box, code delegates (feature, refactoring, bug fix, perf, hillclimb), prose, and judgment go to opus 5.5 at xhigh, and no role runs above xhigh. outside a review panel, fable 5.2 runs only when you name it or after two opus 5.5 runs of the same brief fail. the default panel is fable 5.2 / opus 5.5 / gemini 4 neon. [`/setup-pstack`](./skills/setup-pstack/SKILL.md) changes any of it.", "that's it. the other skills are situational, and the mode skill uses them for you as needed. every model tier defaults to the current session model. [`/setup-pstack`](./skills/setup-pstack/SKILL.md) lets you choose one model for every tier, separate models by capability, and one or more providers for review panels.")],
]);

function replaceBetween(text, start, end, replacement) {
  const startIndex = text.indexOf(start);
  const expected = replacement.replaceAll("__BT__", "`").replaceAll("__FENCE__", "```");
  if (startIndex === -1) {
    if (text.includes(expected)) return text;
    throw new Error(`Missing start marker: ${JSON.stringify(start)}`);
  }
  const ends = Array.isArray(end) ? end : [end];
  const endIndex = Math.min(...ends
    .map((marker) => text.indexOf(marker, startIndex + start.length))
    .filter((index) => index !== -1));
  if (!Number.isFinite(endIndex)) throw new Error(`Missing end marker after ${JSON.stringify(start)}`);
  return text.slice(0, startIndex) + replacement + text.slice(endIndex);
}

function replaceModelPolicy(text) {
  if (text.includes("**Defaults for every `Task` call.**")) {
    return replaceBetween(text, "**Defaults for every `Task` call.**", "You own every subagent's work.", modelPolicy);
  }
  if (text.includes("**Subagent calls.**")) {
    return replaceBetween(text, "**Subagent calls.**", "You own every subagent's work.", modelPolicy);
  }
  if (text.includes("**Model choices.**")) {
    return replaceBetween(text, "**Model choices.**", "You own every subagent's work.", modelPolicy);
  }
  throw new Error("Missing subagent model policy section");
}

function belongsToScope(file) {
  if (scope === "all") return true;
  if (scope === "skills") return file.startsWith("skills/") || file.startsWith("agents/");
  return file.startsWith("docs/") || file === "README.md";
}

function applyTransforms(file, source) {
  let text = source;
  for (const [name, transform] of replacements) {
    if (name.split("#")[0] === file) text = transform(text);
  }
  return text.replaceAll("__BT__", "`").replaceAll("__FENCE__", "```");
}

function listMarkdown(directory) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return listMarkdown(path);
    return entry.isFile() && /\.md$/.test(entry.name) ? [path] : [];
  });
}

const activeFiles = [
  ...listMarkdown("skills"),
  ...listMarkdown("docs"),
  ...listMarkdown("agents"),
  "README.md",
].filter((file) => belongsToScope(file));

const violations = [
  [/(?:\bclaude-(?!code\b|plugin\b|plugins\b)[a-z0-9.-]+|\bgemini-\d[a-z0-9.-]*|\bgrok-[a-z0-9.-]*)/i, "provider-specific model slug"],
  [/\b(?:xhigh|high|medium|low)-fast\b/i, "provider-specific effort slug"],
  [/\b(?:Opus 5\.5|Fable 5\.2|Gemini 4 Neon)\b/i, "provider-specific model default"],
  [/nearest valid slug of the same family|closest valid slug of the same family/i, "vendor-locked fallback rule"],
  [/Fable counts as Claude|outside a review panel, Fable/i, "vendor-specific fallback rule"],
  [/~\/\.cursor\/rules\/pstack-models\.mdc|~\/\.claude\/rules\/pstack-models\.md/i, "non-canonical model config path"],
];

const transformed = new Map();
for (const file of activeFiles) {
  const source = readFileSync(join(root, file), "utf8");
  transformed.set(file, mode === "check" ? source : applyTransforms(file, source));
}

const failures = [];
for (const [file, text] of transformed) {
  for (const [pattern, label] of violations) {
    const globalPattern = new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`);
    for (const match of text.matchAll(globalPattern)) {
      const line = text.slice(0, match.index).split("\n").length;
      failures.push(`${file}:${line}: ${label}`);
    }
  }
}

if (failures.length) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.exitCode = 1;
} else if (mode === "check") {
  process.stdout.write(`PASS: no provider-specific model assumptions in ${scope} instructions\n`);
} else {
  const changed = [];
  for (const [file, text] of transformed) {
    const source = readFileSync(join(root, file), "utf8");
    if (text === source) continue;
    changed.push(file);
    if (mode === "apply") writeFileSync(join(root, file), text);
  }
  process.stdout.write(`${mode === "dry-run" ? "Would update" : "Updated"} ${changed.length} file(s)${changed.length ? `:\n${changed.map((file) => `- ${file}`).join("\n")}` : ""}\n`);
}
