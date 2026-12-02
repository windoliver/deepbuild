# Acceptance tests for #4354: a NaN in a playtest never passes a range check, a goal or an always rule

Written first, blind, from issue #4354 as saved for the job (title and body as of 2026-12-02: the opening paragraph,
Runs on line, Scope, five acceptance criteria and Proof line), the design sections it links (Check input: playtest;
Check input: playtest: rules over every step; Play interface `game.play@1`, in `docs/canvas-primitives.md`, printed by
`node scripts/design-section.mjs --issue 4354`) and base commit `cf8c2e466` (`cf8c2e466189da37d93158171116284312a9282b`),
by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-range.test.ts` | AC1 `#4354.4a0bbc35`: `outOfRange([NaN], [0, 100])` gives step 0, row 0, `NaN`; `outOfRange([[50, NaN]], [0, 100])` gives step 0, row 1, `NaN`; a run publishing `NaN` for a ranged name fails `play.out_of_range` in `runPlaytest`; planted `range-skips-nan` | 3 |
| `ac2-goals.test.ts` | AC2 `#4354.b96ad82c`: `goalTest("score")` on `score = NaN`, `goalTest("score / denom")` on `0 / 0` and `goalTest("sqrt(hp)")` on `hp = -1` evaluate `false`; planted `nonzero-counts-nan` | 2 |
| `ac3-always.test.ts` | AC3 `#4354.90e7c21b`: `always` with `when: "hp"` and `when: "hp != 0"` break `playtest.always` at the first step `hp` is `NaN`, naming that step and `hp: NaN`; planted `nonzero-counts-nan` | 2 |
| `ac4-order.test.ts` | AC4 `#4354.c5319f60`: an `order` rule whose `first` is `NaN` is not satisfied, so a later true `then` fails `playtest.order`; planted `nonzero-counts-nan` | 2 |
| `ac5-planted.test.ts` | AC5 `#4354.6140bf10`: each planted `iface.ts` fails the new judges on its reverted line alone, and the real one passes all four | 2 |
| `helpers.ts` | the criterion IDs, the real module and the two planted ones, a play's answer from chosen values, and the four judges (`rangeProblems`, `goalProblems`, `alwaysProblems`, `orderProblems`), each listing what a module gets wrong | |
| `fixtures/planted/range-skips-nan.ts` | the base's `iface.ts` without its comments, with the fixed goal, rule and `!=` behavior, and `outOfRange` kept as `v < range[0] \|\| v > range[1]` | |
| `fixtures/planted/nonzero-counts-nan.ts` | the base's `iface.ts` without its comments, with the fixed `outOfRange` and `!=`, and `goalTest` and `ruleTest` kept as `at(k) !== 0` | |
| `tsconfig.json` | the type check, as #4290's | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- `outOfRange`, `goalTest` and `ruleTest` from `packages/checks/playtest/iface.ts`, called directly.
- `rulesRead(play, rules)` from `packages/checks/playtest/judge.ts`, which turns each rule's `RuleTest` into a
  `playtest.always` or `playtest.order` break with its `step` and `values`. AC3 and AC4 read the rules through it, so
  the codes and steps are the check's own, not ones these tests build.
- `runPlaytest(input, replica)` from `packages/checks/playtest/run.ts`, for AC1's "failing `play.out_of_range` in
  `runPlaytest`" only. The replica is a `Play` function written here that answers every call with chosen `values`. The
  real replica is `deep-drive`, which needs a cargo build on macOS and can't be made to publish `NaN` from a piece, so
  the replica is mocked: it is the boundary the playtest reaches through `Play`. One bot (`policy: {}`), one run, three
  steps.
- The play interface for the goals and rules declares `score`, `denom`, `hp`, `key` and `door` as `values`, each read
  from its array's first row.

## Readings where the issue leaves a choice

- "The offending step, row and `NaN`": `{ step, row, value }` with `value` `NaN` (`Number.isNaN`). For `[NaN]` that is
  step 0, row 0; for `[[50, NaN]]`, step 0, row 1. In-range values `[[50, 20], 0, 100]` still give `undefined`, so a
  module that fails every value doesn't pass.
- "Failing `play.out_of_range` in `runPlaytest`": `score` ranged `[0, 100]` published as `10, NaN, 20` gives exactly
  one `play.out_of_range` failure, naming `score`, `row 0`, `NaN` and `step 1`, and the check's outcome is `failed`.
- Each goal must evaluate `false` at the step its value is `NaN` and `true` at a later step with a finite nonzero
  value, so a goal that is never true doesn't pass.
- "At the first step `hp` is `NaN`": `hp` is `4, 2, NaN, NaN, 1`. Each rule breaks once, at step 2, and its `values` is
  exactly `{ hp: NaN }`.
- AC4: `key` is `NaN, NaN, 0, 0` and `door` is `0, 0, 0, 1`. The rule `key` then `door` breaks once with
  `playtest.order` at step 3, with `key: 0, door: 1`. With `key` `0, 1, 0, 0` the same rule holds and counts as
  happened, so a module where `first` never counts doesn't pass.
- AC5: a planted twin is a copy of the base's `iface.ts` under `fixtures/planted/`, written with the issue's fixed
  behavior (`!Number.isFinite(v) ||` in `outOfRange`, a result counting as true only when finite and nonzero, and `!=`
  giving 0 when either side is `NaN`), with one line kept as the base has it. The tests import both twins beside the
  real module. Each planted test asserts the judge's exact findings on its twin and that the same judge finds nothing
  in the real module. No `twins/` folder or `twins.json` is written: a twin's `lines.json` must match lines of the
  changed `iface.ts`, which a blind job can't see.
- `nonzero-counts-nan` has the fixed `!=`, so `hp != 0` with `hp = NaN` is 0 there and that rule breaks even with
  `at(k) !== 0`. AC3's planted test therefore expects only the `when: "hp"` finding. `range-skips-nan` reverts only
  `outOfRange`, so AC5 expects it to fail the range judge alone.
- "All existing playtest suite tests pass unchanged" is the implementer's to show (`packages/checks/test/playtest.test.ts`);
  this suite doesn't run it.

## Run them

```sh
npm ci
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4354
node node_modules/typescript/bin/tsc -p tests/acceptance/4354/tsconfig.json
```

`--root` keeps the repo's `vitest.config.ts` out. In the drafting checkout, after `npm ci --ignore-scripts` and no
workspace build, that config didn't load (`@deepbuild/config-eval` has no entry), and this suite needs nothing from it. No hub, network,
model, GPU, cargo or timing is used. Everything runs in under a second.

There is no `lane.json`: the suite needn't run alone. `scripts/lanes-lists.mjs` puts every folder that holds a
`lane.json` into the alone block, whatever the file says.

## What the implementer adds outside this folder

`outOfRange` fails any non-finite value. `goalTest` and `ruleTest` treat a non-finite result as false, or `!=` gives 0
when either side is `NaN` (or both), so a `NaN` goal is never reached, an `always` rule breaks at the step its
expression is `NaN`, and an `order` rule's `NaN` `first` or `then` is false. Regression cases go in the playtest kit and
unit tests.
