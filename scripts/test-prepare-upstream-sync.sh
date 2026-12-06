#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

git init --quiet --bare "$tmp/remote.git"
git init --quiet --initial-branch=main "$tmp/target"
git -C "$tmp/target" config user.name "Sync Test"
git -C "$tmp/target" config user.email "sync-test@example.invalid"
mkdir -p "$tmp/target/skills/poteto-mode" "$tmp/target/scripts"
printf '# Mode\nbase line\n' > "$tmp/target/skills/poteto-mode/SKILL.md"
git -C "$tmp/target" add skills
git -C "$tmp/target" commit --quiet -m "chore: import upstream snapshot"
base="$(git -C "$tmp/target" rev-parse HEAD)"

printf '# Upstream sync log\n\n| Date (UTC) | Source commit | Source pstack tree | Sync branch | Result |\n| --- | --- | --- | --- | --- |\n| baseline | `source` | `tree` | `upstream` | baseline |\n' > "$tmp/target/SYNC-LOG.md"
cp "$root/scripts/prepare-upstream-sync.sh" "$tmp/target/scripts/prepare-upstream-sync.sh"
cp "$root/scripts/check-sync-tokens.mjs" "$tmp/target/scripts/check-sync-tokens.mjs"
git -C "$tmp/target" add SYNC-LOG.md scripts
git -C "$tmp/target" commit --quiet -m "chore: add sync runner"
git -C "$tmp/target" remote add origin "$tmp/remote.git"
git -C "$tmp/target" push --quiet -u origin main

git -C "$tmp/target" checkout --quiet -b upstream "$base"
printf '# Mode\nclaude-opus-9-xhigh-fast\n' > "$tmp/target/skills/poteto-mode/SKILL.md"
git -C "$tmp/target" add skills
git -C "$tmp/target" commit --quiet -m "chore(upstream): add a provider token"
git -C "$tmp/target" push --quiet origin upstream

git -C "$tmp/target" checkout --quiet main
printf '# Mode\nmain-specific line\n' > "$tmp/target/skills/poteto-mode/SKILL.md"
git -C "$tmp/target" add skills
git -C "$tmp/target" commit --quiet -m "docs: change the same upstream line"
git -C "$tmp/target" push --quiet origin main

result="$(bash "$root/scripts/prepare-upstream-sync.sh" 0123456789abcdef0123456789abcdef01234567 89abcdef0123456789abcdef0123456789abcdef origin "$tmp/target")"
printf '%s\n' "$result"
[[ "$result" == *"disposition=attention"* ]]
branch="sync/upstream-0123456789ab"
report="$(git -C "$tmp/target" show "origin/$branch:SYNC-ATTENTION.md")"
[[ "$report" == *"skills/poteto-mode/SKILL.md"* ]]
[[ "$report" == *"claude-opus-9-xhigh-fast"* ]]
[[ "$report" == *"## Why"* && "$report" == *"## Verification"* && "$report" == *"Grep hits"* ]]
branch_tip="$(git -C "$tmp/target" rev-parse "origin/$branch")"
again="$(bash "$root/scripts/prepare-upstream-sync.sh" 0123456789abcdef0123456789abcdef01234567 89abcdef0123456789abcdef0123456789abcdef origin "$tmp/target")"
[[ "$again" == *"disposition=attention"* ]]
[[ "$branch_tip" == "$(git -C "$tmp/target" rev-parse "origin/$branch")" ]]

git clone --quiet --no-hardlinks --branch main "$root" "$tmp/clean-target"
tar --exclude=.git --exclude=node_modules -cf - -C "$root" . | tar -xf - -C "$tmp/clean-target"
git init --quiet --bare --object-format="$(git -C "$root" rev-parse --show-object-format)" "$tmp/clean-remote.git"
git -C "$tmp/clean-target" config user.name "Sync Test"
git -C "$tmp/clean-target" config user.email "sync-test@example.invalid"
git -C "$tmp/clean-target" remote set-url origin "$tmp/clean-remote.git"
git -C "$tmp/clean-target" add -A
git -C "$tmp/clean-target" commit --quiet -m "test: include current sync tooling"
git -C "$tmp/clean-target" push --quiet -u origin main
upstream_base="$(git -C "$tmp/clean-target" log main --format=%H --grep='chore: import pstack upstream snapshot' -1)"
if [ -z "$upstream_base" ]; then
	printf 'import snapshot commit is missing from clean sync test clone\n' >&2
	exit 1
fi
git -C "$tmp/clean-target" checkout --quiet -B upstream "$upstream_base"
mkdir -p "$tmp/clean-target/docs/guide"
printf 'Added by the clean sync test.\n' > "$tmp/clean-target/docs/guide/upstream-sync-fixture.md"
git -C "$tmp/clean-target" add docs/guide/upstream-sync-fixture.md
git -C "$tmp/clean-target" commit --quiet -m "chore(upstream): add a non-conflicting file"
git -C "$tmp/clean-target" push --quiet origin upstream
clean_source_sha="$(git -C "$tmp/clean-target" rev-parse upstream)"
clean_source_tree="$(git -C "$tmp/clean-target" rev-parse 'upstream^{tree}')"
git -C "$tmp/clean-target" checkout --quiet main
clean_result="$(bash "$root/scripts/prepare-upstream-sync.sh" "$clean_source_sha" "$clean_source_tree" origin "$tmp/clean-target")"
printf '%s\n' "$clean_result"
[[ "$clean_result" == *"disposition=ready"* ]]
clean_branch="sync/upstream-${clean_source_sha:0:12}"
[[ "$(git -C "$tmp/clean-target" show "origin/$clean_branch:docs/guide/upstream-sync-fixture.md")" == "Added by the clean sync test." ]]
clean_tip="$(git -C "$tmp/clean-target" rev-parse "origin/$clean_branch")"
clean_rerun="$(bash "$root/scripts/prepare-upstream-sync.sh" "$clean_source_sha" "$clean_source_tree" origin "$tmp/clean-target")"
[[ "$clean_rerun" == *"disposition=ready"* ]]
[[ "$clean_tip" == "$(git -C "$tmp/clean-target" rev-parse "origin/$clean_branch")" ]]

printf 'PASS: conflict drafts contain exact files and token hits; clean sync is idempotent\n'
