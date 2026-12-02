# Acceptance tests for #2395: a click takes the row drawn on top

These tests were written first, from issue #2395 (its four acceptance criteria and its Proof line), the design sections
it links (`node scripts/design-section.mjs --issue 2395`: Mark set and columns `marks@1`; Control: picks on rows and grid
focus; Selection (session state); Mark set: atlas tiles) and those they lean on (Mark set: logic columns), and base
commit `ebd6c3edf`. The job that wrote them never saw an implementation, and it read no other worktree, branch or pull
request. The implementing agent doesn't edit these files (AGENTS.md, Proof). The suite is lean: one test for each clause
that needs its own run, plus the two planted programs the criteria name.

## What was read

- The issue's body and title.
- The design sections above, AGENTS.md, and `docs/parallel-proof.md` (A suite's own lane file).
- At the base, read only to learn how the surfaces are driven:
  - `scripts/proof-change.mjs` (`criterionId`), `scripts/benchmark.mjs`, `scripts/lanes.mjs`, `scripts/lanes-lists.mjs`, `benchmarks/budgets.json`, `benchmarks/canvas.mjs`.
  - The suites `2386/` (the scenario, `Script`, the click and the budget patterns), `535/` (`deep-show run`, logic programs, `alive`), `539/` and `543/`.
  - `crates/deep-show/src/{main,input,spatial}.rs`, `crates/deep-canvas/src/{scope,columns}.rs`, `crates/deep-canvas-marks/src/{atlas,data}.rs`.

Every expected value comes from the issue.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 scripts/lease npx vitest run --root tests/acceptance/2395 --testTimeout=600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/2395
```

Each file builds `deep-show` with cargo in `beforeAll`, using `CARGO_TARGET_DIR` when it is set and `target/` otherwise.
AC3 also builds #544's assembler (`../544/wat`) through `../535/helpers.ts`. When cargo is missing, the result is
BLOCKED, never a pass.

## The surface under test

All clicks go through `deep-show run` on the interaction scope's virtual clock, as #2386's `ac4-clicks.test.ts` drives
it, through `../2386/helpers.ts`. One run presents each document (`deep_show`) and reads its panel's `scope` for the
camera. A second run presents the documents again and clicks: an `input` press and release 60 ms apart at the page
point, mapped to panel px by that camera. The result is read from `state.selection`. A row's ID there is `<set>#<key>`.

## The fixtures (`fixtures.ts`)

All of them are #391 film documents (`../2386/fixtures.ts` `film`) with free rows (`place: free`, columns `x`, `y`,
`tile`) of a solid two-color atlas:

- `hand`: twelve free rows keyed by index, `atlas.cell` and `grid.cell` [32, 48], row k centered at (116 + 8k, 124). The click for row k is (104 + 8k, 124).
- `pair`: two free rows keyed by the text column `name` (`dtype: str`, `params.key: "name"`), cell [32, 32]. `b` is at (216, 216) and `a` at (224, 224), in that written order. `pair-exchanged` swaps the two centers.
- `dead-hand`: the `hand` rows read from a logic item `cards` (`x`, `y` f64, `alive` bool). Its program (WebAssembly text, assembled by #544's assembler) writes `alive` false for row 11 alone. This is the design's only form of `alive` (Mark set: logic columns).
- `two-sets`: the `hand` set (order `a2`) and, stacked under it (order `a1`), `back`: one free row whose cell is [300, 100], centered at (230, 130), so its box is [80, 80, 300, 100].
- `rows`: #2386's 10,000-row set, reused for the budget.

## Criteria to tests

Each ID is `#2395.` followed by the first 8 hex digits of the SHA-256 of the criterion's text (`criterionId`).

| ID | Criterion (short) | File | Planted twin |
| --- | --- | --- | --- |
| `#2395.1c92ebd1` | twelve free rows: click k selects row k | `ac1-hand.test.ts` | `rows_without_draw_place` |
| `#2395.d7621325` | two text-keyed rows: `a`, then `b` | `ac2-text-keys.test.ts` | `rows_stacked_by_key` |
| `#2395.1e975cb3` | dead row 11; a second set under the first | `ac3-dead-and-two-sets.test.ts` | none (the criterion names none) |
| `#2395.425fda9c` | budgets | `ac4-budget.test.ts` (timed) | none |

## Planted programs

Both names are this suite's. A scenario selects them with `"planted": "<name>"`, the same way #2386's
`grid_hit_reads_quads` is selected. At the base, `deep-show run` answers `bad_input` to both.

| Name | Wrong program | Criterion |
| --- | --- | --- |
| `rows_without_draw_place` | The host hands the scope each row with no place in its set's draw (the merge base's way), so rows of one set stack by ID. The click at k = 10 takes row 9. | AC1 |
| `rows_stacked_by_key` | The scope stacks one set's rows by their keys, so `b` sorts above `a` and is taken both times. | AC2 |

`twins.json` maps each criterion to its name. Each twin test asserts the planted selection the criterion states. It then
asserts that the honest check fails, with a message naming what the criterion says: the click (184, 124) with rows 9
and 10, or the first click (230, 230).

## The budget

`ac4-budget.test.ts` is timed (`lane.json`). Its first test reads the record and runs on any machine. It expects
`benchmarks/budgets.json`, as `scripts/budget-tasks.mjs` composes it from `benchmarks/tasks/`, to hold:

```json
{"id": "canvas-row-hit", "command": ["node", "benchmarks/canvas.mjs", "row-hit"], "margin": 0.5, "limits": {},
 "targets": {"row_hit_ms": 2}, "initialReason": "Issue #2395 …", "criteria": ["#2395.425fda9c"]}
```

It also checks that the file passes the lane's `validateBudgets` against the merge base's copy, and that
`scripts/lanes.mjs`'s `timed` holds `tests/acceptance/2395/ac4-budget.test.ts`. The task's ID, its command and its target's name are this
suite's. The 2 ms is the issue's.

The second test does the timing, and it reads the machine first. It uses a release `deep-show` and presents the 10,000 rows. It then runs
40 clicks over them, minus the same run with no click, divided by 80 events. That gives five runs after a warm-up,
judged by `judgeLimit`. Off a reference Mac, or under load, the result is INCONCLUSIVE, never a pass.

"A document with no row set gains no work" is read as the task's own comparison with the merge base at the lane's 50%
margin. That comparison is the whole command's p50 and peak memory, over a bench the implementer writes to include a
press on a document with no row set. The record test asserts the margin. No test here times that side directly:
an in-suite run has no merge-base binary to compare against.

## What the base already does, and these tests don't credit

- AC1: clicks k = 0 to 9 already select row k. They are asserted together with k = 10 and k = 11, which the base gets wrong (it takes row 9).
- AC2: the exchanged click already selects `b`. It is asserted together with the first click, which the base gets wrong (`b`).
- AC3: the twelve clicks over two sets already select first-set rows, and (300, 124) already selects `back#0`. Both are asserted in the same test as the dead-row click, which the base gets wrong (row 9).

## What the implementer adds outside this folder

- The two planted names in `deep-show run`'s scenario `planted`.
- The task `canvas-row-hit` as its own file `benchmarks/tasks/NNNN-canvas-row-hit.json`, and its mode `row-hit` in `benchmarks/canvas.mjs`.
- Nothing in `scripts/lanes-lists.mjs`: this folder's `lane.json` names the timed file.
