# Acceptance tests for #4278: a playtest's band is read with its error

These were written first and blind, from issue #4278 (its Scope, its 7 criteria and its Proof line), the three design
sections it links and base commit 5aee25592. No implementation, other worktree, branch, PR or session was read. The
implementer doesn't edit these files (AGENTS.md, Proof).

## What was read

- `gh issue view 4278`; `node scripts/design-section.mjs --issue 4278 --all` (Check input: playtest; Play interface
  `game.play@1`; How runs become one of five verdicts).
- At the base, only the surfaces called: `packages/checks/playtest/{run.ts (runPlaytest, runSeed, held), types.ts,
  index.ts, judge.ts, iface.ts, bots.ts}`, and `tests/acceptance/{184,555,557,1048}` for conventions.
- Every expected figure is the issue's. The Wilson intervals at 1.96 were worked again by hand from k and n and match the
  issue at three decimals except one bound: 72/80 → 0.8148912 to 0.9484530, which is 0.815 to 0.948, where the issue
  says 0.949 (see Readings); 11/20 → 0.3421 to 0.7418, 20/20 → 0.8389 to 1, 0/20 → 0 to 0.1611, 120/160 → 0.6776
  to 0.8107; the fewest runs with any k whose interval lies in [0.45, 0.55] is 382 (k = 191).

## Run them

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/4278 --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4278
```

Under a second, on any machine with git and tar. No replica, hub, cargo build, port or timing is used, so the folder runs
beside other suites in the unit lane and has no `lane.json` (any `lane.json` puts a folder in the alone lane). The merge
base's playtest is unpacked from git (`git archive 5aee25592 packages/checks/playtest`) into a temp folder by
`mergeBaseRunPlaytest`, for criterion 1's base showing, criterion 4's planted twin and criterion 7's comparison.

## The surface

- The check is `runPlaytest(input, replica)` from `packages/checks/playtest/run.ts`, as at the base. The replica, the
  `Play` boundary the check doesn't own, is written in `helpers.ts` (`replicaReaching`): it maps each run seed back to its
  run index through the base's `runSeed(seed, i)` (the issue: run i's seed is hash(the check's seed, i)) and reaches the
  goal `won` (`band.won` nonzero from step 3 of 6) in the runs the fixture names. A run's track is
  `sha256("track <seed>")`. A run is counted as played when the replica gets a play of its seed without a `track` (the
  replay's play carries one).
- The input is the base's: one policy bot with `share: {won: [min, max]}`, `runs` omitted (20) or given, a play interface
  declaring `won` and `health`, and the goal `{name: "won", when: "won"}`.
- Read from the result: `outcome`, `testsRun`, `failures[].test` and `.message`, `evidence`, and `runs[]` with `seed`,
  `track`, `outcome.kind` and `replay`, all as at the base.

What is mine, where the issue gives no spelling:

- A band failure is one failure whose message contains `playtest.band`. It names k and n as `k of n` or `k of its n`;
  the interval as its two bounds, lower first, at most 8 non-digit characters apart (`0.815 to 0.949`, `[0.815, 0.949]`),
  each spelled as the issue does at three decimals, with `0` and `1` also allowed as `0.000` and `1.000`; and the band
  the same way (`[0.3, 0.8]` or `0.3 to 0.8`).
- INCONCLUSIVE (criterion 4) is the result's `outcome` equal to that of the same check with an `order` rule whose `then`
  is never true (at the base, `uncounted`), no `playtest.band` failure, and exactly one failure whose message names
  `120 of 160`, the word `INCONCLUSIVE`, the interval, the band and the word `upper`.
- A refusal (criterion 5) is no play of any run seed, `testsRun` 0, an outcome other than `passed`, and exactly one
  failure whose message names the band, `160` and `382` as whole numbers. "Taken" is: runs are played and no failure says
  `refused` or names 382.
- Criterion 7's "evidence equals the merge base's by hash" is SHA-256 of `JSON.stringify(result.evidence)`, from the
  same input and replica, against the merge base's playtest.

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| #4278.2901d5c0 (16/20, 36/40, 72/80 fails at 80) | `ac1-fails-at-80.test.ts` | fails `playtest.band` at 80 runs naming 72 of 80, 0.815 to 0.949 and the band; the merge base passes it at 20 runs with share 0.8 |
| #4278.38032dae (11/20 passes at 20) | `ac2-passes-at-20.test.ts` | passes at 20 runs and plays no more; planted twin: the check given `runs: 40` fails that test by its count |
| #4278.28bb96de (20/20 and 0/20 fail at 20) | `ac3-all-or-none.test.ts` | 20 of 20 fails naming 0.839 to 1; 0 of 20 fails naming 0 to 0.161; neither plays past run 19 |
| #4278.445bdde8 (120/160 INCONCLUSIVE) | `ac4-inconclusive.test.ts` | reads as an unhappened order rule at 160 runs, naming 120 of 160, 0.678 to 0.811, the band and the upper edge; planted twin: the merge base's playtest, which reads the share alone, passes it and fails the test |
| #4278.4763332e ([0.45, 0.55] refused) | `ac5-refused.test.ts` | refused before any run naming the band, 160 and 382; with `runs: 50` it is taken |
| #4278.0eb85537 (80 runs' evidence, run 57) | `ac6-added-runs.test.ts` | 80 runs, each listed by its seed with its track, outcome and replay, track and replay in `evidence`; an `always` rule (`health > 0`) broken only in run 57 fails the check, naming run 57 |
| #4278.16c87294 (no share, base's evidence) | `ac7-no-share.test.ts` | 20 runs, evidence hash equal to the merge base's |

## Readings

- Fixtures: criterion 1 loses runs 4, 9, 14, 19, 44, 54, 64 and 74 (16 of 20, 36 of 40, 72 of 80); criterion 2 loses
  the odd runs 1 to 17 and wins every run after 19; criterion 4 loses every fourth run (15 of 20 … 120 of 160);
  criterion 5 wins the even runs, so with `runs: 50` it reads 200 of 400, inside.
- "Plays no more" and "fails at n runs" are read as the replica getting first plays of exactly runs 0 to n − 1.
- Criterion 1's interval (redrafted after a dispute): the Wilson interval at 1.96 of 72 of 80 is 0.8148912 to
  0.9484530 (0.8148931 to 0.9484524 at z = 1.959964), so 0.815 to 0.948 at three decimals; the issue's 0.949 rounds
  twice. The test reads the issue's interval as figures rounded to three decimals: the message names two numbers
  spelled with three decimals, lower then upper, at most 8 non-digit characters apart, each within 0.001 of the issue's
  figure (0.814 to 0.816, then 0.948 to 0.950), so both 0.815 to 0.948 and 0.815 to 0.949 pass. Every other interval
  the issue names matches plain rounding and is still matched as spelled.
- Criterion 2's interval is not asserted: a pass names no failure and the issue names no other field for it. That test
  passes at the base (BASE-FAILURE.txt); its planted twin carries its proof.
- Criterion 6's "naming that run" is read as `run 57` in the failure's `test` or message, and only one `playtest.always`
  failure.
