---
name: setup-pstack
description: Configure provider/model choices for pstack capability tiers in ~/.agents/pstack-models.md. Use for /setup-pstack or changing pstack's model providers.
---

# Setup pstack

Write `~/.agents/pstack-models.md`, the single user configuration for pstack model providers and capability tiers.

## Steps

### 1. Detect available models and providers

List the provider and model identifiers the current agent tool can use. Use its model list or tool schema when available. If the tool does not expose a list, ask the user for provider/model identifiers they can use. Do not invent identifiers.

For each identifier, record the provider and the exact model identifier accepted by the current harness. Do not infer a provider from a model name.

### 2. Read the current configuration

Read `~/.agents/pstack-models.md` when it exists. Keep its current values unless the user changes them. If it does not exist, start with `inherit-parent` for every tier.

The configuration has five capability tiers:

| Tier | Use |
| --- | --- |
| `deep-code` | Code implementation and debugging |
| `fast-verify` | Verification work where a fast model is useful |
| `judgment-prose` | Review, judgment, and writing |
| `swarm-worker` | Default model for routine parallel workers |
| `review-panel` | Candidate, adversary, and cross-judge panels |

### 3. Choose models and providers

Ask whether the user wants one model for every tier or separate choices per tier. For a single-model setup, use that provider/model identifier for all five tiers. Otherwise, ask for one provider/model identifier for each of the first four tiers and one or more for `review-panel`.

Offer `inherit-parent` for every tier. It means omit the model field so the worker uses the current session model. The default for every tier is `inherit-parent`.

For a multi-provider panel, ask which providers the user wants represented. Store one `provider/model-id` entry per panel member, separated by commas. A one-entry panel is valid. Repeat that entry when a workflow needs more than one candidate from the same model.

### 4. Validate the choices

Check every provider/model identifier against the available identifiers or the user's confirmed list. Check that each selected provider is supported by the current harness. Do not replace an unavailable choice with a model from another provider. Ask for a replacement or use `inherit-parent`.

When the user requests a multi-provider panel, check that its entries name at least two distinct providers. If the parent provider is known, cross-judge selection must use a configured panel entry from another provider. If no such entry exists, the workflow skips the cross-judge and says why.

### 5. Show the proposed configuration

Show all five tiers and their provider/model identifiers. Mark `inherit-parent` as the current-session model. List any configured panel entries that cannot run in this harness. Ask the user to accept the configuration or name changes.

### 6. Dry-run the output

Render the complete file before writing it. Check that it has each tier exactly once, that every value is `inherit-parent` or a confirmed provider/model identifier, and that a panel has no empty entries. When the user asks for a dry run, show this output and stop without writing.

### 7. Write the configuration

Write `~/.agents/pstack-models.md` with the five tier entries shown below. Replace the whole file so reruns produce the same format. Keep provider/model identifiers unchanged. The active harness maps each identifier to the model fields its agent tool accepts.

```md
# pstack model configuration
# Values are provider/model identifiers confirmed for the current agent tool.
# inherit-parent omits the model field and uses the current session model.
deep-code: inherit-parent
fast-verify: inherit-parent
judgment-prose: inherit-parent
swarm-worker: inherit-parent
review-panel: inherit-parent
```

### 8. Confirm

Tell the user that the configuration was written. Tell them the pstack skills read it when they run. Rerunning this skill updates it.

### 9. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." On yes, invoke `/create-verification-skill` (resolves wherever pstack is installed: workspace, user, or plugin). On no, move on without pushing.

### 10. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." On yes, invoke `/create-formal-verification-skill` (resolves wherever pstack is installed: workspace, user, or plugin). On no, move on without pushing.
