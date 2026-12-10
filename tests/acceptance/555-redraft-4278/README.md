# Blind redraft for #4278 of #555 AC1, `tests/acceptance/555/ac01-crawler.test.ts`

Written blind: this job saw only issues #555 and #4278, the design as #4278 changes it (Check input: playtest, the band
sentences, with the owner's [0, 0] and [1, 1] sentence), the base commit `5aee25592` (origin/main when #4278 started) and
the original suite. It never saw an implementation of #4278. The implementing agent doesn't edit these files (AGENTS.md,
Proof). The original folder is unchanged.

Criterion kept: AC1 `#555.c6cb5bbb`, "The crawler fixture, a piece whose logic generates three 32 × 32 floors of 6 to 10
rooms, each with one locked vault and its key elsewhere on the floor, under a brief whose play interface names its grid,
classes, locks, hero, hp, depth, turn, won and dead and its move, wait and descend actions, with span {steps: 4,000} and
the goal deep = depth >= 3, passes a playtest of 20 runs each by the descender with share {deep: [0.9, 1]}, the explorer,
the seeded legal bot, and a policy that only waits with expect {deep: miss} and share {dead: [1, 1]}; every run that
reaches no goal ends after exactly 4,000 steps, and every run replays without its bot to the same full-state hashes"

## Why a redraft

The original asserts `testsRun` is 4 × 20 = 80 and reads each bot's runs at i = 0 to 19 only. Under #4278 a band is read
from the Wilson interval at 1.96 of its share; a band whose interval neither lies inside nor wholly outside makes its bot
play as many runs again, at 20, 40, 80 and 160 runs, run i's seed staying hash(the check's seed, i), and every added run
counts in `testsRun` (#4278 criterion 6). The descender at 20 of 20 reads the interval 0.839 to 1, which crosses 0.9, so a
correct #4278 plays at least 40 descender runs and the original's 80 fails it. The owner chose (Dec 4, 2026, in the #4278
session) a blind redraft of #555's criterion-1 test.

## What changed, and what was kept

- Kept, imported from `../555/helpers.ts` and `../555/programs.ts`: the crawler fixture and its piece, the locked play
  interface (`lockPlay`), the four bots with their bands and expectation (`DESCENDER_BAND`, `EXPLORER`, `LEGAL`,
  `WAITING_BAND`), `runs: 20`, seed 555, span {steps: 4,000}, the goals, the pool of two debug replicas and the hub with
  the playtest plug-in. Kept in the test: the floors' shape from each of the first 20 seeds; the outcome `passed`; for
  every run, values for depth and dead on every step, no goal reached meaning exactly 4,000 steps, no run past 4,000
  steps, every entry the writer bot's, its track in the evidence, its track played again without its bot to the same
  checkpoints and final hash; at least one run reaching no goal; the waiting policy never reaching deep and every one of
  its runs dead; the ported rule (each first-party bot's entries are one listed row a step). `rowMadeBy` is the
  original's `rowFor`, copied because it lives in the original's test file.
- Changed: each bot's runs are read at every i the check played, not only 0 to 19, and must be runs 0 to n − 1 at
  hash(555, i). The explorer, the legal bot and the waiting policy owe 20 (no band; and the owner's sentence: a [1, 1]
  band is read at its first look and never played again). The descender owes the first look among 20, 40, 80 and 160
  whose Wilson interval at 1.96 of the runs reaching deep lies inside [0.9, 1], read here from each run's own depth
  values; a look wholly outside, or none inside by 160, is a gap, since the criterion says the playtest passes.
  `testsRun` must be the sum of what each bot owes (60 plus the descender's runs), not 80.
- Changed: the descender's share is no longer checked as k / 20 ≥ 0.9; its band holding is the interval check above.
- Every check on a run (4,000 steps, replay, evidence, writer, the ported rule) covers the added runs too: an added run
  is a run like any other.

## What the test asserts

One test, in this order: the floors of the first 20 seeds; the playtest passes; each bot played exactly runs 0 to n − 1
with n as owed (the descender's from its looks), and every waiting run dies; `testsRun` equals the sum; every run's
values, span, writer, evidence and replay; the ported rule over the first-party bots' runs.

## Base behavior

At the base a band is read as one number, so 20 of 20 holds at 20 runs and the descender plays 20. The test is written to
fail there at "the runs each bot played, read look by look": the descender played 20 runs, not runs 0 to 39, its band at
20 runs reading 20 of 20, interval 0.839 to 1, which crosses 0.9; then `testsRun` 80 is not 60 + 40.

The one base run (BASE-FAILURE.txt) did not get that far. It failed earlier, in the original suite's `openHub`: at the
base, `packages/checks/playtest/deepbuild.json` carries a digest that does not match its files, so the base's host refuses
to install the plug-in. That is main's stale digest, not this test's. The expected-reason failure is therefore
INCONCLUSIVE on this base; it needs one run against a base whose playtest package installs.

## What was read

Issues #555 and #4278 (`gh issue view`); `AGENTS.md`; `docs/canvas-primitives.md` Check input: playtest at the base (the
design-section script prints nothing for closed issues); `tests/acceptance/555/` (every file);
`tests/acceptance/184/helpers.ts`; `tests/acceptance/533/helpers.ts`; `tests/acceptance/557/lane.json` and
`tests/acceptance/1016-redraft-4578/` for the forms.

## How to run

```sh
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/555-redraft-4278
npx tsc --noEmit -p tests/acceptance/555-redraft-4278
```

Mac only (the replica). `lane.json` puts the folder on the alone line.

## Files

- `ac01-crawler.test.ts`: the test.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
