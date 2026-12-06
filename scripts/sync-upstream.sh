#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 3 ] || [ "$#" -gt 4 ]; then
	printf 'usage: sync-upstream.sh <source-repository> <source-ref> <target-repository> [push-remote]\n' >&2
	exit 64
fi

source_repo="$1"
source_ref="$2"
target_repo="$(git -C "$3" rev-parse --show-toplevel)"
push_remote="${4:-}"
current_branch="$(git -C "$target_repo" branch --show-current)"

if [ -z "$current_branch" ]; then
	printf 'target repository must have a branch checked out\n' >&2
	exit 1
fi
if [ -n "$(git -C "$target_repo" status --porcelain)" ]; then
	printf 'target repository has uncommitted changes\n' >&2
	exit 1
fi

source_sha="$(git -C "$source_repo" rev-parse --verify "${source_ref}^{commit}")"
source_tree="$(git -C "$source_repo" rev-parse --verify "${source_sha}:pstack")"
remote_upstream=false
base_ref=""

if [ -n "$push_remote" ] && git -C "$target_repo" ls-remote --exit-code "$push_remote" refs/heads/upstream >/dev/null 2>&1; then
	git -C "$target_repo" fetch --quiet "$push_remote" refs/heads/upstream:refs/remotes/$push_remote/upstream
	base_ref="refs/remotes/$push_remote/upstream"
	remote_upstream=true
elif git -C "$target_repo" show-ref --verify --quiet refs/heads/upstream; then
	base_ref="refs/heads/upstream"
else
	base_ref="$(git -C "$target_repo" log "$current_branch" --format=%H --grep='chore: import pstack upstream snapshot' -1)"
	if [ -z "$base_ref" ]; then
		printf 'cannot initialize upstream: import snapshot commit was not found in %s\n' "$current_branch" >&2
		exit 1
	fi
fi

tmp="$(mktemp -d)"
worktree="$tmp/upstream"
cleanup() {
	local status=$?
	trap - EXIT
	if [ -d "$worktree" ]; then
		if ! git -C "$target_repo" worktree remove --force "$worktree" >/dev/null 2>&1; then
			printf 'failed to remove temporary upstream worktree %s\n' "$worktree" >&2
			if [ "$status" -eq 0 ]; then status=1; fi
			exit "$status"
		fi
	fi
	if ! rm -rf "$tmp"; then
		printf 'failed to remove temporary sync directory %s\n' "$tmp" >&2
		if [ "$status" -eq 0 ]; then status=1; fi
	fi
	exit "$status"
}
trap cleanup EXIT

mkdir -p "$tmp/snapshot"
git -C "$source_repo" archive --format=tar "$source_sha" pstack | tar -x --strip-components=1 -f - -C "$tmp/snapshot"
if [ ! -d "$tmp/snapshot/skills" ] || [ ! -f "$tmp/snapshot/README.md" ]; then
	printf 'source commit %s does not contain the expected pstack tree\n' "$source_sha" >&2
	exit 1
fi

git -C "$target_repo" worktree add --quiet -B upstream "$worktree" "$base_ref"
git -C "$worktree" rm -r -q --ignore-unmatch -- .
cp -R "$tmp/snapshot/." "$worktree/"
git -C "$worktree" add -A

base_tree="$(git -C "$target_repo" rev-parse --verify "${base_ref}^{tree}")"
upstream_tree="$(git -C "$worktree" write-tree)"
branch_changed=false
initialized=false
if [ "$base_tree" != "$upstream_tree" ]; then
	branch_changed=true
	git -C "$worktree" config user.name "${GIT_AUTHOR_NAME:-github-actions[bot]}"
	git -C "$worktree" config user.email "${GIT_AUTHOR_EMAIL:-41898282+github-actions[bot]@users.noreply.github.com}"
	git -C "$worktree" commit --quiet -m "chore(upstream): sync cursor/plugins/pstack at ${source_sha:0:12}"
	upstream_tree="$(git -C "$worktree" rev-parse --verify 'HEAD^{tree}')"
fi

if [ -n "$push_remote" ]; then
	if [ "$remote_upstream" = false ] || [ "$branch_changed" = true ]; then
		git -C "$target_repo" push --quiet "$push_remote" refs/heads/upstream:refs/heads/upstream
	fi
	if [ "$remote_upstream" = false ]; then initialized=true; fi
fi

last_source_tree=""
if [ -f "$target_repo/SYNC-LOG.md" ]; then
	while IFS='|' read -r _ _ _ logged_tree _; do
		logged_tree="${logged_tree//\`/}"
		logged_tree="${logged_tree//[[:space:]]/}"
		if [[ "$logged_tree" =~ ^[[:xdigit:]]{40,64}$ ]]; then last_source_tree="$logged_tree"; fi
	done < "$target_repo/SYNC-LOG.md"
fi

changed=true
if [ "$source_tree" = "$last_source_tree" ]; then changed=false; fi

daily_commit=false
sync_date="${SYNC_DATE:-$(date -u +%Y-%m-%d)}"
if [ "$changed" = false ] && [ -n "$push_remote" ] && [ "$current_branch" = "main" ]; then
	if [[ ! "$sync_date" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
		printf 'sync date must use YYYY-MM-DD format\n' >&2
		exit 64
	fi
	daily_branch="daily-sync-$sync_date"
	daily_marker="| \`$daily_branch\` |"
	daily_already_recorded=false
	while IFS= read -r line; do
		case "$line" in
			*"$daily_marker"*) daily_already_recorded=true; break ;;
		esac
	done < "$target_repo/SYNC-LOG.md"
	if [ "$daily_already_recorded" = false ]; then
		printf '| %s | `%s` | `%s` | `%s` | no pstack changes |\n' \
			"$sync_date" "$source_sha" "$source_tree" "$daily_branch" >> "$target_repo/SYNC-LOG.md"
		git -C "$target_repo" add SYNC-LOG.md
		git -C "$target_repo" commit --quiet -m "chore(sync): upstream sync done ${sync_date}"
		git -C "$target_repo" push --quiet "$push_remote" "HEAD:refs/heads/$current_branch"
		daily_commit=true
	fi
fi

printf 'source_sha=%s\nsource_tree=%s\nupstream_tree=%s\nbranch_changed=%s\nchanged=%s\ninitialized=%s\ndaily_commit=%s\n' \
	"$source_sha" "$source_tree" "$upstream_tree" "$branch_changed" "$changed" "$initialized" "$daily_commit"
if [ "$changed" = false ]; then
	if [ "$daily_commit" = true ]; then
		printf 'summary=No pstack changes; recorded daily sync completion for %s\n' "$sync_date"
	elif [ "$branch_changed" = true ]; then
		printf 'summary=Repaired upstream branch to the pstack tree already recorded on main\n'
	elif [ "$initialized" = true ]; then
		printf 'summary=Initialized the upstream branch at the pstack tree already recorded on main\n'
	else
		printf 'summary=No pstack tree change for source commit %s\n' "$source_sha"
	fi
else
	printf 'summary=Main has not recorded pstack source tree %s from source commit %s\n' "$source_tree" "$source_sha"
fi
