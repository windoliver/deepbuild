# #3784: docs/spine.json names the merges main holds

Issue #3784: `docs/spine.json` (written by `222153ffb`, 2026-11-03) recorded each spine task's landing merge by SHA,
and main's history after `9a28494a1` was rewritten since, so 19 of those SHAs are no longer on main and #567's AC2 and
AC3 fast tests fail. These tests were drafted blind, from the issue, the design and the base commit `4d8a9eb04` only.

## The criterion and its tests

One criterion, `#3784.e552c2d4`:

> Every merge `docs/spine.json` names is on main's first-parent line, each replaced SHA having the same tree, author
> time and commit time as the one it replaces, and #567's AC2 and AC3 fast tests pass on main with the recorded start,
> landing and days unchanged

`spine.test.ts` holds four tests, each tagged `#3784.e552c2d4`, through the surfaces the issue names: the file
`docs/spine.json`, git, and `tests/acceptance/567/fast.test.ts`.

1. **On main's first-parent line.** Every `merge` in the checkout's `docs/spine.json` is in
   `git rev-list --first-parent HEAD` (run on main, HEAD is main; a change branch's first-parent line runs onto main's).
2. **Same tree and times as the one it replaces.** "The one it replaces" is the merge `docs/spine.json` named as
   `222153ffb` wrote it (`git show 222153ffb:docs/spine.json`). The record must list the same tasks and landings in the
   same order, so each merge pairs with the one it replaced; for each merge whose SHA differs, `git log -1
   --format=%T %at %ct` of the two must be equal.
3. **Start, landing and days unchanged.** `started`, `landed` and `days` equal the values `222153ffb` recorded.
4. **#567's AC2 and AC3 pass.** Runs #567's own fast tests, `vitest run --root tests/acceptance/567 fast.test.ts -t
   '#567\.934c6451|#567\.317a15a0'` with a JSON report: at least one AC2 and one AC3 test run, and every one of them
   passes. AC1 is filtered out (it needs the built CLI and deep-hook, and the issue doesn't name it). Suite 567 is
   not edited; its tests run unchanged.

## BLOCKED, never a pass

A test throws an Error whose message starts `BLOCKED` when it can't judge: no git history or a shallow clone,
`222153ffb` missing, a merge `222153ffb` recorded missing from the clone (the pre-rewrite commits are reachable only
from refs other than main, such as old backup branches, so a clone of main alone lacks them), `docs/spine.json`
missing or not JSON, vitest not installed, or #567's run writing no report. When one of #567's AC2 or AC3 tests hits its
own timeout and none fails on a judgement, test 4 throws `INCONCLUSIVE` with the load reading: under heavy load
#567's wrong-record tests can exceed their 120 s limit, and an unjudged test never passes.

## Running

    NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3784 --no-file-parallelism
    node node_modules/typescript/bin/tsc -p tests/acceptance/3784/tsconfig.json --noEmit

Test 4 runs #567's AC2 and AC3, which read git history for each of the record's merges: minutes under load.

## On the base

The base `4d8a9eb04` already holds the fix: `b770b00ba` ("the spine's record names its 19 rewritten merges by the SHAs
main holds", Part of #3784) replaced the 19 SHAs. All four tests pass there (BASE-FAILURE.txt), so the merge base is
no wrong program; the criterion is proven by the planted twins in `twins/` (twins/README.md).
