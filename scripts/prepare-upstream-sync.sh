#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ] || [ "$#" -gt 4 ]; then
	printf 'usage: prepare-upstream-sync.sh <source-commit> <source-tree> [remote] [target-repository]\n' >&2
	exit 64
fi

source_sha="$1"
source_tree="$2"
remote="${3:-origin}"
repo_arg="${4:-$PWD}"
repo="$(git -C "$repo_arg" rev-parse --show-toplevel)"
cd "$repo"
branch="sync/upstream-${source_sha:0:12}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
conflicts=""
merge_output=""
token_hits=""
validation_errors=""
attention=false

if [ -n "$(git status --porcelain)" ]; then
	printf 'sync checkout must be clean before preparing a branch\n' >&2
	exit 1
fi

git fetch --quiet "$remote" \
	"+refs/heads/main:refs/remotes/$remote/main" \
	"+refs/heads/upstream:refs/remotes/$remote/upstream"

run_checks() {
	local token_mode="$1"
	if [ "$token_mode" = "worktree" ]; then
		if ! node scripts/validate-sync.mjs >"$tmp/validation.log" 2>&1; then
			attention=true
			validation_errors+="$(<"$tmp/validation.log")\n"
		fi
	else
		validation_errors+="CI validation skipped because the upstream merge conflicted.\n"
	fi
	set +e
	node scripts/check-sync-tokens.mjs --base "refs/remotes/$remote/main" --head "refs/remotes/$remote/upstream" >"$tmp/raw-tokens.log" 2>&1
	local raw_token_status=$?
	set -e
	if [ "$raw_token_status" -ne 0 ]; then
		attention=true
		token_hits="$(<"$tmp/raw-tokens.log")"
	fi
	if [ "$token_mode" = "worktree" ]; then
		set +e
		node scripts/check-sync-tokens.mjs --base "refs/remotes/$remote/main" --worktree >"$tmp/worktree-tokens.log" 2>&1
		local worktree_token_status=$?
		set -e
		if [ "$worktree_token_status" -ne 0 ]; then
			attention=true
			worktree_hits="$(<"$tmp/worktree-tokens.log")"
			if [ -n "$token_hits" ]; then token_hits+="\n"; fi
			token_hits+="$worktree_hits"
		fi
	fi
}

log_has_result() {
	local expected
	expected='| `'"$source_sha"'` | `'"$source_tree"'` | `'"$branch"'` | '"$1"' |'
	while IFS= read -r line; do
		case "$line" in *"$expected"*) return 0 ;; esac
	done < SYNC-LOG.md
	return 1
}

append_log() {
	if log_has_result "$result"; then return; fi
	printf '| %s | `%s` | `%s` | `%s` | %s |\n' \
		"$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$source_sha" "$source_tree" "$branch" "$result" >> SYNC-LOG.md
}

write_attention_report() {
	{
		printf '## Why\n\nThe scheduled upstream sync found a conflict, a new platform/model token, or a failed validation. Automatic merge is disabled until review.\n'
		printf '\n## What changed\n\n'
		if [ "$merge_status" -eq 0 ]; then
			printf 'The upstream snapshot is on the sync branch, but the workflow did not mark it ready.\n'
		else
			printf 'The upstream merge was aborted. The sync branch contains this report only.\n'
		fi
		printf '\n## Scope\n\nSource commit: `%s`\n\nSource pstack tree: `%s`\n\nSync branch: `%s`\n' "$source_sha" "$source_tree" "$branch"
		printf '\n## Tradeoffs\n\nThe workflow leaves `main` unchanged. Resolve the reported items, remove `SYNC-ATTENTION.md` from the branch, and remove the `sync-needs-attention` label before resuming automatic sync.\n'
		printf '\n## Blast Radius\n\nThe `upstream` branch was updated. This PR does not merge the snapshot into `main`.\n'
		printf '\n## Verification\n'
		if [ -n "$conflicts" ]; then
			printf '\n### Conflicting files\n\n%s\n' "$conflicts"
		fi
		if [ -n "$merge_output" ]; then
			printf '\n### Merge output\n\n```text\n%s\n```\n' "$merge_output"
		fi
		if [ -n "$token_hits" ]; then
			printf '\n### Grep hits for new platform or model tokens\n\n```text\n%s\n```\n' "$token_hits"
		fi
		if [ -n "$validation_errors" ]; then
			printf '\n### Validation output\n\n```text\n%b\n```\n' "$validation_errors"
		fi
	} > SYNC-ATTENTION.md
}

finish_branch() {
	append_log
	if [ "$attention" = true ]; then write_attention_report; fi
	git add -A
	if git diff --cached --quiet; then return; fi
	git commit --quiet -m "chore(sync): prepare pstack upstream ${source_sha:0:12}"
	git push --quiet "$remote" "$branch"
}

if git ls-remote --exit-code "$remote" "refs/heads/$branch" >/dev/null 2>&1; then
	git fetch --quiet "$remote" "refs/heads/$branch:refs/remotes/$remote/$branch"
	git checkout --quiet -B "$branch" "refs/remotes/$remote/$branch"
	if [ -f SYNC-ATTENTION.md ]; then
		attention=true
	else
		merge_status=0
		run_checks worktree
		if [ "$attention" = true ]; then
			result="needs-attention"
			finish_branch
		elif ! log_has_result ready; then
			result="ready"
			append_log
			git add SYNC-LOG.md
			git commit --quiet -m "chore(sync): record pstack snapshot ${source_sha:0:12}"
			git push --quiet "$remote" "$branch"
		fi
	fi
	disposition="ready"
	if [ "$attention" = true ]; then disposition="attention"; fi
	printf 'branch=%s\ndisposition=%s\nsource_sha=%s\nsource_tree=%s\n' \
		"$branch" "$disposition" "$source_sha" "$source_tree"
	exit 0
fi

git checkout --quiet -b "$branch" "refs/remotes/$remote/main"
set +e
git merge --no-commit --no-ff "refs/remotes/$remote/upstream" >"$tmp/merge.log" 2>&1
merge_status=$?
set -e

if [ "$merge_status" -ne 0 ]; then
	conflicts="$(git diff --name-only --diff-filter=U)"
	merge_output="$(<"$tmp/merge.log")"
	run_checks upstream
	git merge --abort >/dev/null
	attention=true
else
	if ! node scripts/apply-model-agnostic.mjs >"$tmp/model.log" 2>&1; then
		attention=true
		validation_errors+="$(<"$tmp/model.log")\n"
	fi
	if ! node scripts/apply-playbook-overlays.mjs >"$tmp/overlays.log" 2>&1; then
		attention=true
		validation_errors+="$(<"$tmp/overlays.log")\n"
	fi
	if ! node scripts/compile-custom-skills.mjs >"$tmp/skills.log" 2>&1; then
		attention=true
		validation_errors+="$(<"$tmp/skills.log")\n"
	fi
	run_checks worktree
fi

result="ready"
if [ "$attention" = true ]; then result="needs-attention"; fi
finish_branch
disposition="ready"
if [ "$attention" = true ]; then disposition="attention"; fi
printf 'branch=%s\ndisposition=%s\nsource_sha=%s\nsource_tree=%s\n' \
	"$branch" "$disposition" "$source_sha" "$source_tree"
