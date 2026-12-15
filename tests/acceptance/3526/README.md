# Acceptance tests for #3526, AC1 and AC7: the cache lint finds a holder by its shape, and the budgets hold

Written first, blind, by a job that saw only issue #3526 (its problem, Scope, seven criteria and Proof), the design
sections it links (`node scripts/design-section.mjs --issue 3526`: Numbers version 0 has to hold, How we know version 0
works, Frame budget) and the base commit `f982cff48a` (main). No implementation existed. This folder holds two criteria
only: AC1 (the cache lint) and AC7 (budgets). Two other blind jobs write AC2 and AC6, and AC3, AC4 and AC5. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `scripts/cache-lint.mjs` and `scripts/lint-root.mjs`, `tests/acceptance/1431/`
(`ac4-lint.test.ts`, `helpers.ts`), the nine holders where they stand at the base, `scripts/proof-change.mjs`
(`criterionId`), `scripts/benchmark.mjs` (`judgeTask`, `judgeLimit`, `validateBudgets`), `scripts/budget-window.mjs`
(how a window judges one task), `scripts/budget-tasks.mjs`, `benchmarks/canvas.mjs` and `benchmarks/canvas-judge.mjs`,
`benchmarks/tasks/0092-canvas-patch-settled.json` and `0126-canvas-look-frames.json`, `docs/parallel-proof.md` (12a,
Budget windows), `scripts/throttle.mjs`, and the suites `4372`, `2700` and `66` for their shape.

## Run them

```sh
node scripts/throttle.mjs test --wait 120 -- node --test --test-reporter=spec tests/acceptance/3526/ac1-lint.test.mjs
node scripts/throttle.mjs test --wait 120 -- node --test --test-reporter=spec tests/acceptance/3526/ac7-budgets.test.mjs
```

`ac1-lint.test.mjs` builds nothing. It runs `node scripts/cache-lint.mjs` over this checkout, and with `--root` over
three temporary copies: the merge base (`git merge-base HEAD origin/main`) as `git archive` gives it, and this
checkout's files (tracked and untracked, ignored left out) with one planted holder each. Each copy leaves out `tests`,
`docs`, `packages`, `reports` and `packs`, which hold no crate.

`ac7-budgets.test.mjs`'s first test reads `benchmarks/budgets.json` only. Its second needs `DEEP_3526_BASE`, a checkout
of the merge base with `npm ci` run in it. Unset, it fails `BLOCKED` and times nothing. For each task it times, it runs
`measure.mjs <task> <base>` under a `timed` grant (`--wait 120`) from inside the test. A grant that doesn't come fails
`INCONCLUSIVE: no timed grant`. A task the change adds runs its own command in the merge-base checkout too, so a
first-paint bench the change adds must be copied into `DEEP_3526_BASE` by hand before the run, or it reads `BLOCKED`.

## Criteria to tests

Each ID is `#3526.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed.

| ID | Criterion | Tests | Wrong program each fails on |
|---|---|---|---|
| `#3526.9a4d9f44` | AC1: the lint fails on the merge base naming the nine; passes on the change with counts by shape and by name; a planted `static` map in `crates/deep-app/src` and a planted `Box::leak` in a frame's path each fail, naming it | `ac1-lint.test.mjs`, four tests | The merge base's lint, which finds a holder only by `Kept<...>` or by `NAMED`: it passes the merge base, prints no counts by shape or by name, and passes both planted holders |
| `#3526.881343db` | AC7: on the reference Mac, compared with the merge base, `canvas-look-frames` and `canvas-patch-settled` take no longer a frame and a taste card's first paint is no later | `ac7-budgets.test.mjs`, two tests | The merge base's `benchmarks/budgets.json`, where no task names this criterion and none times a taste card's first paint; a change that loosens either task's budget, which `validateBudgets` refuses |

## The nine holders, as the lint names them on the merge base

The issue's line numbers were read at `5a81b58de`. At the base `f982cff48a` they stand as follows, and the test needs
each file and name, not the line:

| File | Name |
|---|---|
| `crates/deep-app/src/pictures.rs` | `DECODED`, `MANIFESTS` (in `thread_local!`) |
| `crates/deep-effects-render/src/scene.rs` | `SEEDED` |
| `crates/deep-show/src/physics.rs` | `BAKED` (in `thread_local!`) |
| `crates/deep-canvas-scene3d/src/memo.rs` | `Memo::ies` |
| `crates/deep-show/src/film_operator.rs` | `CACHE` |
| `crates/deep-effects-render/src/docops.rs` | `MARKS` |
| `crates/deep-effects-render/src/frame.rs` | `HELD` |
| `crates/deep-marks-render/src/raster.rs` | `SEEN` |

The issue's ninth, `SEEN` in `crates/deep-canvas-scene3d/src/sets.rs`, is not a static at the base: #2381 moved the
photometric table cache into the `ies` field of `deep_canvas_scene3d::memo::Memo`, which the GPU layer's `App.memo`
holds for the process's life. As the lint names a struct's field, it is `Memo::ies`.

## Readings where the issue leaves a choice

- **A FAIL line.** As the lint prints one today: `FAIL cache: <path>:<line>: <message>`, the path relative to the root.
  A holder is named when its name stands in the message as a whole word (`Memo::ies` as written).
- **The PASS line's counts.** One `PASS cache` line holding a number before `by shape` and a number before `by name`,
  in any wording, as `PASS cache: 83 holders found by shape and 7 by name …`. The count by shape is above 0.
- **Fails.** Exit 1, as today; exit 2 is the lint's `BLOCKED`, not a finding.
- **The planted static.** `crates/deep-app/src/planted_3526.rs`, a module `lib.rs` declares, holding a `pub static`
  `LazyLock<Mutex<HashMap<String, Vec<u8>>>>` with no declaration and a function that fills it. One FAIL line at that
  file names `PLANTED_PICTURES_3526`.
- **The planted leak in a frame's path.** `crates/deep-effects-render/src/frame/planted_3526.rs`, a module of
  `deep-effects-render`'s `frame` (which every process that draws an effect runs each frame), holding a function that
  returns `Box::leak` of a label made from its argument, with no declaration. One FAIL line at that file, at the
  function's line or the leak's, names `Box::leak` or the function `pass_label_3526`.
- **How the budget window measures AC7.** By docs/parallel-proof.md 12a, a budget criterion that says "in the local
  preflight" is met by the budget window's record once a task of `benchmarks/budgets.json` names it in `criteria`. The
  first test asks that `canvas-look-frames`, `canvas-patch-settled` and at least one other task (the taste card's
  first paint; no task times it at the base) name `#3526.881343db`, with `validateBudgets` holding the merge base's
  budgets unchanged.
- **"No longer a frame" and "no later".** The second test judges each task as `budget-window.mjs` does (`judgeTask`
  against the merge base, the task's limits, instructions retired, work, a lowered ceiling, its targets through its
  bench's `judge`, and the load at or above the cores), and adds, for each target, the change's five readings judged by
  `judgeLimit` against the worst of the merge base's five. Only PASS passes; off a reference Mac, under load or with
  idle cores unread, `judgeLimit` reads INCONCLUSIVE, and the test fails with that word.
