#!/usr/bin/env bash
set -euo pipefail
export SYNC_DATE=2026-12-06

root="$(git rev-parse --show-toplevel)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

git init --quiet --initial-branch=main "$tmp/source"
git -C "$tmp/source" config user.name "Sync Test"
git -C "$tmp/source" config user.email "sync-test@example.invalid"
mkdir -p "$tmp/source/pstack/skills/example"
printf 'upstream v1\n' > "$tmp/source/pstack/README.md"
printf 'name: example\n' > "$tmp/source/pstack/skills/example/SKILL.md"
git -C "$tmp/source" add .
git -C "$tmp/source" commit --quiet -m "upstream v1"

git init --quiet --bare --object-format=sha256 --initial-branch=main "$tmp/target-remote.git"
git init --quiet --object-format=sha256 --initial-branch=main "$tmp/target"
git -C "$tmp/target" config user.name "Sync Test"
git -C "$tmp/target" config user.email "sync-test@example.invalid"
mkdir -p "$tmp/target/skills/example"
cp "$tmp/source/pstack/README.md" "$tmp/target/README.md"
cp "$tmp/source/pstack/skills/example/SKILL.md" "$tmp/target/skills/example/SKILL.md"
git -C "$tmp/target" add .
git -C "$tmp/target" commit --quiet -m "chore: import pstack upstream snapshot"
source_sha="$(git -C "$tmp/source" rev-parse HEAD)"
source_tree="$(git -C "$tmp/source" rev-parse "${source_sha}:pstack")"
printf '# Upstream sync log\n\n| Date (UTC) | Source commit | Source pstack tree | Sync branch | Result |\n| --- | --- | --- | --- | --- |\n| baseline | `%s` | `%s` | `upstream` | imported snapshot |\n' "$source_sha" "$source_tree" > "$tmp/target/SYNC-LOG.md"
git -C "$tmp/target" add SYNC-LOG.md
git -C "$tmp/target" commit --quiet -m "docs: record upstream baseline"
git -C "$tmp/target" remote add origin "$tmp/target-remote.git"
git -C "$tmp/target" push --quiet -u origin main
main_before="$(git -C "$tmp/target" rev-parse HEAD)"

first="$(bash "$root/scripts/sync-upstream.sh" "$tmp/source" main "$tmp/target" origin)"
printf '%s\n' "$first"
[[ "$first" == *"changed=false"* ]]
[[ "$first" == *"initialized=true"* ]]
[[ "$first" == *"daily_commit=true"* ]]
git -C "$tmp/target" ls-remote --exit-code origin refs/heads/upstream >/dev/null
upstream_before="$(git -C "$tmp/target" rev-parse upstream)"
daily_tip="$(git -C "$tmp/target" rev-parse main)"
[[ "$main_before" != "$daily_tip" ]]
[[ "$(git -C "$tmp/target" show -s --format=%s main)" == "chore(sync): upstream sync done $SYNC_DATE" ]]
[[ "$(git -C "$tmp/target" show -s --format='%an <%ae>' main)" == "Sync Test <sync-test@example.invalid>" ]]
daily_log="$(git -C "$tmp/target" show main:SYNC-LOG.md)"
expected_row="| $SYNC_DATE | \`$source_sha\` | \`$source_tree\` | \`daily-sync-$SYNC_DATE\` | no pstack changes |"
[[ "$daily_log" == *"$expected_row"* ]]

second="$(bash "$root/scripts/sync-upstream.sh" "$tmp/source" main "$tmp/target" origin)"
printf '%s\n' "$second"
[[ "$second" == *"changed=false"* ]]
[[ "$second" == *"daily_commit=false"* ]]
[[ "$daily_tip" == "$(git -C "$tmp/target" rev-parse main)" ]]
[[ "$upstream_before" == "$(git -C "$tmp/target" rev-parse upstream)" ]]

next_day="$(SYNC_DATE=2026-12-07 bash "$root/scripts/sync-upstream.sh" "$tmp/source" main "$tmp/target" origin)"
printf '%s\n' "$next_day"
[[ "$next_day" == *"daily_commit=true"* ]]
[[ "$(git -C "$tmp/target" show -s --format=%s main)" == "chore(sync): upstream sync done 2026-12-07" ]]

printf 'upstream v2\n' >> "$tmp/source/pstack/README.md"
printf 'Cursor-only instruction\n' > "$tmp/source/pstack/skills/example/new.md"
git -C "$tmp/source" add .
git -C "$tmp/source" commit --quiet -m "upstream v2"

third="$(bash "$root/scripts/sync-upstream.sh" "$tmp/source" main "$tmp/target" origin)"
printf '%s\n' "$third"
[[ "$third" == *"changed=true"* ]]
[[ "$(git -C "$tmp/target" show upstream:README.md)" == *"upstream v2"* ]]
[[ "$(git -C "$tmp/target" show upstream:skills/example/new.md)" == "Cursor-only instruction" ]]
set +e
token_hits="$(node "$root/scripts/check-sync-tokens.mjs" --base main --head upstream 2>&1)"
token_status=$?
set -e
[[ "$token_status" -eq 1 ]]
[[ "$token_hits" == *"skills/example/new.md:1"* ]]
upstream_after="$(git -C "$tmp/target" rev-parse upstream)"

fourth="$(bash "$root/scripts/sync-upstream.sh" "$tmp/source" main "$tmp/target" origin)"
printf '%s\n' "$fourth"
[[ "$fourth" == *"changed=true"* ]]
[[ "$fourth" == *"branch_changed=false"* ]]
[[ "$upstream_after" == "$(git -C "$tmp/target" rev-parse upstream)" ]]

source_sha="$(git -C "$tmp/source" rev-parse HEAD)"
source_tree="$(git -C "$tmp/source" rev-parse "${source_sha}:pstack")"
printf '| sync test | `%s` | `%s` | `sync/upstream-test` | ready |\n' "$source_sha" "$source_tree" >> "$tmp/target/SYNC-LOG.md"
git -C "$tmp/target" add SYNC-LOG.md
git -C "$tmp/target" commit --quiet -m "docs: record synced upstream tree"
git -C "$tmp/target" push --quiet origin main

fifth="$(bash "$root/scripts/sync-upstream.sh" "$tmp/source" main "$tmp/target" origin)"
printf '%s\n' "$fifth"
[[ "$fifth" == *"changed=false"* ]]
[[ "$upstream_after" == "$(git -C "$tmp/target" rev-parse upstream)" ]]

printf 'PASS: no-change, updated snapshot, token report, remote update, and merged-state no-op\n'
