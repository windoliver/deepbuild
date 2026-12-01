# Acceptance tests for #3937: shared lists split per package and per suite

Drafted blind from issue #3937, `docs/parallel-proof.md`, `docs/technical-design.md`, `AGENTS.md` and the base commit `0899f101d`, where every ratchet and failure list is one whole-repo JSON file. Per AGENTS.md the implementing agent doesn't edit these tests; a dispute goes to a blind redraft.

The one criterion, `#3937.0430567a`:

> Shared ratchet and failure lists (`known-failures.json`, ceiling lists, budget task definitions) are stored per-package/per-suite rather than as single whole-repo JSON files, and two PRs touching disjoint packages do not edit a common list file.

Run with Node 22 or later, with `node_modules` present (the comment ratchet reads `typescript`):

```
node --test tests/acceptance/3937/*.test.mjs
```

The suite takes about two minutes. It needs no cargo, no network and no throttle grant, and nothing in it waits on a timer. On the base all five tests fail at an assertion, each naming the one whole-repo list both changes edit (`BASE-FAILURE.txt`).

## How the tests see the lists

Each test works on a scratch copy of this checkout's work tree (the files git lists, tracked or untracked and not ignored), made into a git repository of its own under the system temporary folder with `origin/main` at its first commit and `node_modules` linked to this checkout's. Nothing is written into this checkout; the copy is removed at the end. A "unit" is `packages/<name>`, `crates/<name>` (also `extensions/`, `apps/`, `spikes/`); a "suite" is an acceptance issue number.

1. **Comment ceilings** (`scripts/comment-ratchet.mjs --write`, the list's own writer). After one `--write` on the copy to settle it, the test removes one ordinary `//` comment line from a source file under `packages/<a>/src/` and runs `--write`, records every file other than the source that git then sees changed, puts the comment back and checks the ratchet now fails naming that file; then the same in `packages/<b>`. The two changes must edit no file in common, and no list file a change edits may name a path of another package (`"packages/<other>/`).
2. **Size ceilings** (`scripts/size-ratchet.mjs`, which has no writer). The test drops one line from a file over 1,500 lines in one unit, reads the ratchet's FAIL finding for it and the list file its Fix line names, lowers that file's entry for the path (keyed by the repo path or by the path relative to the list's folder) until the finding clears, and records the changed files; then the same in another unit. Same two assertions.
3. **Wait ceilings** (`scripts/wait-ratchet.mjs`): the same as size, by blanking one unmarked `setTimeout`/`setInterval`/`sleep(` line in a test file under `packages/<a>/test/` or `crates/<a>/tests/`.
4. **Known failures** (`readRun` from `scripts/lanes.mjs`, the lanes' reader of listed failures and skips, imported from the copy and given the copy as `cwd`). Every string shaped like a test ID (`<file> › <name>`) in any JSON file of the copy is offered to `readRun` as a FAIL and as a note-less skip; the IDs it reads as `LISTED` are the known ones. A file governs an ID when changing the ID's text in that one file alone makes `readRun` stop listing it. At least two suites or units must be listed, and no governing file may list IDs of two suites or units.
5. **Budget task definitions** (`benchmarks/budgets.json` today, read by perf and the budget window). Six frozen tasks from disjoint benchmarks (`hook-startup`, `evidence-put-5mb`, `canvas-patch-apply`, `wiki-build`, `record-append-20k`, `asks-raise-answer`) must each still be defined in a JSON file outside `tests/`, `docs/` and `reports/` (an object with that `id` and a `command` array, or a file named after the task holding a `command`), and no two of them in a common file.

## Readings where the issue leaves a choice

- **The layout is free.** No test names a new file. Where each list lives is read from the program itself: the comment writer's own edits, the Fix line of the size and wait ratchets, `readRun`'s reading, and the task definitions found in the tree. The lists stay JSON (`.json` or `.jsonc`), and the size and wait ratchets keep naming in each finding's Fix line the list file to edit, as they do today.
- **Granularity.** Per package/crate for the ceilings; per suite (an acceptance issue's folders, its `cargo --test acceptance_<n>` target included), package or crate for known failures, with top-level `tests/<file>` IDs as one unit; per benchmark for budget tasks, checked only on six tasks from clearly different areas, so grouping related benchmarks in one file still passes. Finer splits pass too.
- **Aggregates.** A checked-in aggregate that every change regenerates is still a common list file two PRs edit, so these tests fail it; a generated aggregate kept out of git (ignored) is not seen.
- **Not covered.** `scripts/doc-ceilings.json` governs sections of the design docs, not packages, so no disjoint-package change edits it; `lint`, `lintIssues` and `timing` of `known-failures.json` have no reader these tests reach without the lint lane's own run; the lane lists, `scripts/repo-rules.json` and `packages/contracts/digests.json` the issue measures are outside its criterion's three named lists. Whole-repo settings of `budgets.json` (`release`, `preflight`, `harness`) may stay where they are.
- A planted file's own failures elsewhere (the base already fails a few comment and size findings on unrelated files) are not judged: only findings naming the changed file are read.
