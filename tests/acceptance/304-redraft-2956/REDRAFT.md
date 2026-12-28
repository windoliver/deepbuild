# Blind redraft of #304's budget criterion under #2956

## The criterion, word for word

`#304.cabba859`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: matching every installed entry adds under 2 ms at p95 to the hook path, inside deep-hook's hook overhead budget of 10 ms at p95 on top of process start (#17), and checking one entry's planted call and twin at install runs the check mode twice, each inside that budget"

## Why it was redrafted

The first draft keeps its own list of reference Macs with only the two M3s (Mac15,7 and Mac15,12). The design now names
four ("The reference Macs are four": Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB),
and #2956 says a test that keeps its own copy of the list keeps it, and a criterion that needs the Mac18,1 to count goes
to that test's blind redraft. The only machine in reach is a Mac18,1. This folder writes the test afresh; the first
draft is not edited or deleted, and a person approves the swap.

## Inputs

Read: issue #304 (its text as handed to this job); `docs/technical-design.md`: "Every task carries its own budgets",
"The reference Macs", the budget table (Hook overhead: "Under 10 ms at p95 on top of process start, except holds"), the
Load rule (Sessions that know about each other), Dogfooding and Repo guards (the comment and wait ratchets); base commit
`58c845f6b` (`origin/main`): `scripts/benchmark.mjs`, `scripts/perf.mjs`, `benchmarks/budgets.json` (its
`deep-hook-guards` task, whose reason names #304, and `deep-hook-overhead`), `benchmarks/deep-hook.mjs` (`overhead`
and `guards` modes, the native no-op `deep-hook-floor`), `crates/deep-hook/src/main.rs` (`check`),
`crates/deep-hook/default-rules.json`, `packages/hub/src/guards.ts` (how the hub runs check mode),
`scripts/wait-ratchet.mjs`, `scripts/lanes-lists.mjs` and `scripts/lanes.mjs`; `tests/acceptance/304/README.md` ("How
to run" and "The surface under test") and `helpers.ts`; for conventions only,
`tests/acceptance/262-redraft-1830/budgets.test.ts` and `tests/acceptance/1113-redraft-3296/`.

Disclosed: the permitted "The surface under test" section holds a "Budgets (AC8)" subsection that says how the first
draft times this criterion (one build on both sides, 20 entries added through `deep guard add`, a `fn main() {}` no-op,
the two M3s). This redraft read it there and nowhere else.

Not read: any `*.test.ts` in `tests/acceptance/304/` (the first draft's `budgets.test.ts` included), its
`BASE-FAILURE.txt`, the git history of those files, and GitHub issues, PRs and comments.

## The surface

- **deep-hook**, release builds, as a hook entry runs it: `deep-hook claude-code PreToolUse`, the payload on stdin, `HOME`
  the side's; and its check mode, `deep-hook check` with `{"entry": <guard@1>, "call": <call>}` on stdin, answering
  `{"matched":true|false}`, as the hub's install runs it (`packages/hub/src/guards.ts`).
- **`deep hub run`** of each side's build, up, on the side's home, so the hook path is the whole path with the hub up.
- **`rules.json`** under each home: what deep-hook matches.
- **The native no-op**, `target/release/deep-hook-floor`, built with deep-hook: process start.
- **The perf lane**: `benchmarks/budgets.json`, `validateBudgets` and `approvedItems`.

Imported unchanged from `../304/helpers.ts`: `DEFAULT_RULES`, `NODE`, `REPO`, `bashCall`, `buildDeepHook`, `childEnv`,
`cleanup`, `defaultsFile`, `makeHome`, `newSession`, `own`, `parseObject`, `preToolUse`, `rootOf`, `tempDir` and the
`Hub` and `Line` types. New here: building the merge base and starting a hub from a given build (the suite's `startHub`
always starts this checkout's).

## What the tests assert

1. The perf lane has a task whose reason names #304, `benchmarks/budgets.json` passes `validateBudgets` against the
   merge base's, and the task's command runs to exit 0.
2. **The four numbers**, on two sides: this checkout's release deep-hook and hub, with `rules.json` holding every shipped
   entry (`crates/deep-hook/default-rules.json`, as setup installs them); and the merge base's (`git merge-base HEAD
   origin/main`, built in a temp folder with `git archive`, this checkout's `node_modules` cloned in, `npm run build
   --workspaces` and `cargo build --release --locked -p deep-hook` into its own target folder; when this checkout's tree
   outside `tests/` equals the merge base's, its own build is the merge base's), with `rules.json` holding no entry.
   Each run makes 200 rounds, each timing from spawn to exit, in order: this checkout's hook on a PreToolUse `ls` call;
   the merge base's on the same call; the no-op; check mode on one shipped entry's planted call; check mode on its twin.
   The entry is the first shipped one whose planted call and twin name no placeholder. A run reads:
   - **match**: p95 of this checkout's hook less p95 of the merge base's hook with no entry, against **2 ms**;
   - **overhead**: p95 of this checkout's hook less p95 of the no-op, against **10 ms**;
   - **planted** and **twin**: p95 of each check mode call less p95 of the no-op, each against **10 ms**.
   One warm-up run, then five, each number judged on its own. Every timed hook must allow the `ls` call, check mode must
   answer matched on the planted call and not matched on the twin, and each `rules.json` must be unchanged after the
   run, or the test fails: otherwise the time is not the criterion's. FAIL on any number fails the test; PASS needs all
   four.
3. The wrong program (below) reads FAIL on every number.

Why the merge base's hook with no entry is the baseline: "matching every installed entry adds ... compared with the
merge base" is the hook path this change gives you with every entry installed, over the merge base's with nothing to
match. Timing the same build with and without entries would hide a change that slowed the hook path itself, and timing
both builds with every entry would read 0 when the merge base already matches them.

## The timing rule, and why

The design's, through `judgeLimit`: five runs after warm-up; PASS when all five are within the limit; FAIL when all five
are over it by more than the margin (the larger of 5% and the runs' spread); otherwise INCONCLUSIVE with all five
attached. A run counts only on one of the design's four reference Macs (model, chip and memory all matching one row of
this test's own copy of the design's list), on mains power, Low Power Mode off and the thermal state nominal. Anywhere
else, or when a build fails (then `BLOCKED`), the test skips with every reading printed, never passes.

**Load.** The design's Load rule makes a timing run under load past the core count count neither way, and the perf lane's
limits read INCONCLUSIVE under load. The one-minute load is read at each run's start and end; above the core count the
result is INCONCLUSIVE. The test never waits for the load; `lane.json` runs the folder alone.

**p95 on top of process start** is the design's hook overhead: p95 less the p95 of a native no-op's start, as the base's
`benchmarks/deep-hook.mjs` reads it with `deep-hook-floor`.

## The wrong program

No selectable slow plant exists on the base (deep-hook has no feature or setting that slows matching, and the hub's
`DEEP_HUB_PLANT` values include none). The wrong program is a twin deep-hook, written by the test into its temp folder:
a shell script that starts Node with an empty program, then `exec`s this checkout's release deep-hook with the same
arguments and stdin. It replaces this checkout's deep-hook for the hook and both check mode calls; the merge base's
side and the no-op are unchanged. Its answers are the real deep-hook's, so the checks on each call hold. Expected on a
reference Mac: each number tens of ms, far over 2 and 10 ms: FAIL on all four, and the third test passes. Any PASS fails
the third test, naming the readings.

It slows the whole process, not the matcher alone: a slow matcher can't be planted on the base. A matcher that took more
than 2 ms over every entry is caught the same way, since the hook's exit waits on it.

## Gaps and assumptions

- "At install runs the check mode twice": this test times two check mode runs, the planted call's and the twin's, each
  inside the budget. That the install runs exactly those two is the install's behaviour (#304's other criteria), not
  timed here.
- "Every installed entry" is every shipped default entry, written as `rules.json` after the hub is up, as the base's
  `deep-hook.mjs guards` does; entries you or an extension add are not timed.
- The merge base's build reuses this checkout's `node_modules` (cloned).
- Not run here (no test slot on this machine): vitest, the type-check
  (`node node_modules/typescript/bin/tsc -p tests/acceptance/304-redraft-2956/tsconfig.json`) and the lint lane's
  ratchets on these files.

## How to run

```sh
npm ci                                   # once: the merge base's build clones this node_modules
npm run build --workspaces               # this checkout's hub
npx vitest run --root tests/acceptance/304-redraft-2956 --no-file-parallelism
```

The test builds this checkout's release deep-hook (the suite's `buildDeepHook`) and the merge base itself; the merge
base's release build takes minutes. Nothing else may build `target/release` while it runs.

## Files

- `budgets.test.ts`: the three tests.
- `lane.json`: runs the folder alone, as a timed file.
- `tsconfig.json`: the suite's own shape.
