# Pstack clone plan

This work makes `main` a maintainable clone of `cursor/plugins/pstack`. The `upstream` branch contains only the exact upstream plugin tree at the repository root. Local changes live outside upstream-owned paths. Four change units land in order. Unit 1 is active now. Units 2 and 3 depend on it. Unit 4 depends on both.

## Unit 1: Import upstream snapshot

- Depends on: the empty initial commit on `main`.
- Branches: create `upstream` from the initial commit, then fast-forward `main` to it.
- Files: the root tree comes only from `cursor/plugins/pstack` at the fetched source commit. No local files are added.
- Change: use a sparse checkout limited to `pstack/`, then create an import commit whose root tree is that upstream subtree.
- Result: both branches point at the upstream snapshot. The `upstream` tree is byte-for-byte equivalent to the source subtree.
- Verification: compare Git tree object IDs, confirm sparse-checkout includes only `pstack`, confirm `upstream` is an ancestor of `main`, and inspect both branch tips.
- Live check: inspect the checked-out files on `main` and compare their tree with the sparse checkout.
- Performance check: not applicable. This unit changes tracked content and Git history only; it adds no runtime path.

## Unit 2: Document ownership and extension points

- Depends on: Unit 1.
- Branches: commit to `main` after `upstream`.
- Files: `ARCHITECTURE.md`, `AGENTS.md`, `custom-skills/README.md`, and `patches/README.md`.
- Change: document branch ownership, the sync contract, customization locations, and the requested commit rules. Keep upstream-owned files unchanged.
- Result: contributors can identify where each local change belongs and how commits are checked.
- Verification: review the documentation against the actual branch tree and check the staged file list contains Markdown only.
- Live check: follow the documented branch contract with Git commands against the local branches.
- Performance check: not applicable. This unit changes documentation only.

## Unit 3: Add repeatable daily sync

- Depends on: Unit 2.
- Branches: commit code separately from Unit 2.
- Files: `scripts/`, `.github/workflows/`, and any minimal check configuration needed to run the required pnpm commands honestly.
- Change: add an idempotent sync command and a daily workflow. Refresh only `upstream`, verify its tree, merge it into `main`, and fail rather than overwrite local changes.
- Result: repeated sync runs converge on the current upstream tree without editing upstream-owned files by hand.
- Verification: run the exact required `pnpm typecheck`, `pnpm lint`, and `pnpm test` commands. Exercise the sync twice against a disposable local Git source, including a no-change run and an upstream update.
- Live check: run the sync command against the configured upstream and verify the resulting branch trees and ancestry.
- Performance check: not applicable. The sync runs once per day and performance is not a product requirement; correctness and safe retries are the gates.

## Unit 4: Verify and publish

- Depends on: Units 1, 2, and 3.
- Branches: push `upstream` and `main` to `https://github.com/hilfialkaff/pstack` after checking the remote state.
- Files: no source changes unless a verification finds a defect.
- Change: compare the latest upstream subtree with `upstream`, check that `upstream` is an ancestor of `main`, inspect commit separation, and publish both branches.
- Result: the remote has the exact upstream branch and the customized `main` branch with clean, separate commits.
- Verification: fetch both pushed refs and repeat the tree, ancestry, and commit-content checks from the remote refs.
- Live check: clone the published repository and verify both branches.
- Performance check: not applicable. This unit publishes Git refs and runs no product workload.

## Dependency graph

```text
Unit 1 -> Unit 2 -> Unit 3 -> Unit 4
```

Only Unit 1 runs in this phase. No later unit is included in its commit.
