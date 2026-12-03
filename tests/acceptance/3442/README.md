# Acceptance tests for #3442: step ceilings from every reference Mac's reading, held to the fuel budget's cap

Written first, from issue #3442 (its Scope, six criteria and Proof line), the design (`docs/canvas-primitives.md`:
Logic: work across steps, Logic: step blocks, Check input: logic kinds; `docs/technical-design.md`: Sandbox and
budgets, Numbers version 0 has to hold) and the base commit `2d8281c90`, by a job that saw no implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind redraft.

Nothing here was built or run when it was written: the machine needed a coordinator's slot for that.

## The surfaces the implementation adds

The issue's criteria need records no surface at the base takes: three readings, one Mac's reading missing. This suite
picks the smallest surface the design already has a precedent for (`--verdict`, a test's knob that starts `deep-logic`
or `deep-show run` as another build): a startup flag, so no agent can hand a check a record.

- **`deep-logic --metering <file>`** and **`deep-show run --metering <file>`**: the process reads its metering record
  from `<file>` instead of `crates/deep-logic/metering.json`, for every ceiling, `deep_kinds`' `step_ceilings` and
  `logic.budget` alike. Without the flag each reads the shipped record. Tests never edit the shipped record.
- **The record's shape**: `{"readings": [<reading>, ...]}`, one reading a reference Mac. A reading is today's whole
  record: `fingerprint` (its `model` is the Mac, e.g. `Mac17,10`), `build`, `engines`, `fuel`, `steps`, `runs`,
  `fixed` and `ns_per_fuel: {app, web}`. The tests give each reading the same `fixed`, so which reading's fixed cost a
  frame uses doesn't matter here.
- **`deep_kinds` `op: step_ceilings`** answers `{"step_ceilings": {rate → {class → {app, web}}}, "rests_on": [model,
  ...]}`: the table as at the base, and beside it the models of the readings its ceilings rest on, each once.
- **`logic.budget`** (`deep-logic`'s `budget` call): each `ceiling` failure carries `mac`, the model whose reading its
  host's ceiling divides by (the largest ns per fuel unit for that host), beside `item`, `step`, `host`, `fuel` and
  `ceiling`; and `report.rests_on` repeats the table's list.
- **`benchmarks/budgets.json`**: two tasks, `logic-step-ceilings` (times `deep_kinds`' `step_ceilings` reply) and
  `logic-budget-kit` (times `logic.budget` over the logic kit's bakes), each with a `margin`, `criteria` naming
  `#3442.7e25e3a8`, and a command naming a script of the checkout.

The test's readings: `Mac17,10` 0.25 app / 0.391 web, `Mac15,7` 0.40 / 0.62, `Mac15,12` 0.37 / 0.58, in that order (the
issue's 0.25, 0.40 and 0.37). The record missing a Mac holds `Mac17,10` and `Mac15,12`.

## Criteria to tests

| Criterion | Test | What it asserts |
|---|---|---|
| `#3442.eec48b10` | `cap.test.ts` (2) | The merge base's table, planted as its arithmetic (0.25 / 0.391, no cap), fails the judge naming `60 Hz work_product app` and 12000000. The shipped table and the table from a record of 0.1 ns per fuel unit hold no entry above 10,000,000 for any rate, class and host; under 0.1 ns each entry is the formula held to the cap (work product, app, 60 Hz: exactly 10,000,000). A work product's 30 Hz item is `pipelined` in logic.budget's report and held to at most 10,000,000 on app and web, under both records. |
| `#3442.b6b11c27` | `largest.test.ts` | Under the three readings, figure, work product and showpiece at 60 Hz in the app are 7,500,000, and every entry is ⌊frame CPU × 3/4 ÷ ⌈rate ÷ 60⌉ ÷ the host's largest reading⌋ held to the cap (±1). The table from a record of the first reading alone, and from one reading of the mean, fail the judge naming the reading used (`the first`, 0.25; `mean`, 0.34) for `60 Hz work_product app`. |
| `#3442.b9e678dd` | `bake.test.ts` | A work product whose step 1 uses 9,000,000 fuel (within one loop) at 60 Hz, under the three readings, reads FAIL with exactly one ceiling failure: `heavy`, step 1, host app, its fuel, ceiling 7,500,000, `mac` `Mac15,7`. Under the merge base's one reading (0.25) the same bake reads PASS and the judge fails it. |
| `#3442.43e8505c` | `missing.test.ts` | Under the record lacking `Mac15,7`, `rests_on` is exactly `Mac17,10` and `Mac15,12` in the table and in logic.budget's report, and the table is the formula over those two. The table and report from the three readings, which name `Mac15,7`, fail the judge naming it. |
| `#3442.e3dd5876` | `traps.test.ts` | Every logic kit fixture the `fixtures` call of `deep-show run` lists, with each logic item's `budget.fuel` 1,000,000 and the suite's item `runs_past` (a loop of 1,000, 50,000, 200,000 and 1,000 iterations a step, so its third step runs past 1,000,000), baked 4 steps: each item's step hashes and failed marks, and each trap's item, step, kind, function and offset, equal the merge base's recording in `base.json`. |
| `#3442.7e25e3a8` | `budget.test.ts` | The two budget tasks exist, name the criterion, have a margin and a script, and `benchmarks/budgets.json` passes `validateBudgets` against the merge base's. The budget window runs and times them; this file doesn't. |

## The recording (criterion 5)

"Traps at the same instruction as before" is the merge base's own bake, so `base.json` holds it. It is not in this
draft: nothing could be run. Make it once, in a checkout of `2d8281c90` with this folder copied in:

```sh
cargo build --locked --bin deep-logic --bin deep-show
node tests/acceptance/3442/record.mjs
```

`record.mjs` refuses a checkout whose `crates/` differ from its commit, and a recording in which `runs_past` doesn't
trap. Until `base.json` exists, `traps.test.ts` reads BLOCKED.

## Wrong programs

Criteria 1, 2, 3, 4 and 6 fail on the merge base: its table holds 12,000,000 and a pipelined item is held to
24,000,000; it refuses `--metering` (exit 2, `bad_input`); its budgets hold no such tasks. Each judge's planted input is
also run inside its test, as the table above says.

Criterion 5 holds on the merge base, so its wrong program is the twin `traps-at-fuel-cap` (`twins.json`), in line
form: `crates/deep-logic/src/world/world_impl.rs`'s step call takes its fuel from the fuel budget's cap, 10,000,000,
instead of the item's `budget.fuel`. `runs_past`'s third step (about 2,400,000 fuel) then runs on without a trap, and
`traps.test.ts` fails naming the fixture, `runs_past` and the step. If the change edits that line, the twin is stale and
goes to this job's redraft.

## Run them

```sh
npx vitest run --root tests/acceptance/3442 --no-file-parallelism
```

`DEEP_BIN_DIR` names a folder holding built `deep-logic` and `deep-show`; without it the first file builds both
(debug) in this checkout's `target/`. The folder runs alone (`lane.json`).

## What this suite does not prove

- That the shipped record holds a reading from each reference Mac: the readings need a reference Mac in a budget window.
- The `missing` list against `crates/deep-show/reference-macs.json`, which on main names four Macs: the criterion asks
  only that the table and the report name the Macs the ceilings rest on.
- The design text's amendment and #212's worked numbers: docs, reviewed by diff.
- Planted documents of the logic kit (`logic-determinism`, `logic-budget`, `logic-tuning`): the `fixtures` call leaves
  them out, so criterion 5 covers `counter` and `readers` and whatever else that call lists.
