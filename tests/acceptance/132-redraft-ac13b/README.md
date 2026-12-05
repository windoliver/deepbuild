# Blind redraft of #132.0eeaf685: the breakable wall's and the dummy's budgets

Written blind from issue #132's body, its design sections, `AGENTS.md` and the base checkout at `9ed09eace` ("Merge
pull request #4801 …"). The job that wrote it saw no implementation of #132, and no other worktree, branch, stash or
pull request. The implementing agent never edits these files (AGENTS.md, Proof).

## What was read

- `AGENTS.md` (Proof, Delivery) and issue #132 (Scope, Fields, criteria, Proof); its epic is #310.
- `node scripts/design-section.mjs --issue 132`: Breakable, Breakable `breakable@1` and Breakable: stress loading
  (their Cost lines: about 4 KB per active piece, about 12 B per bond), Contact material: strength, and the checkpoint
  ring of the timeline section.
- The first draft of this suite's shared fixtures (`tests/acceptance/132/helpers.ts`, `README.md`, `tsconfig.json`),
  imported read only: `shotWallWorld`, `wallAsset`, `bakeCall`, `doc`, `breakableOf`, `recordFailures`,
  `BREAKABLE_TASK`; through them `tests/acceptance/522/helpers.ts` (`checkpointsOf`, imported here too, `inconclusive`)
  and `tests/acceptance/524/helpers.ts` (`standing`, `load`, `judgeTask`, and the soft labs' budget test as the pattern).
- `scripts/benchmark.mjs` (`judgeTargets`, `judgeLimit`, `validateBudgets`), `scripts/budget-tasks.mjs`,
  `benchmarks/physics.mjs` and the physics tasks in `benchmarks/tasks/`.

## Criterion → test

| Criterion part | Test (`budgets.test.ts`) |
| --- | --- |
| checkpoints under 4 KB per active piece, plus 12 B per bond with stress loading | `#132.0eeaf685 the shot 300-piece wall's checkpoints while breaking stay under 4 KB per active piece over the intact wall's, plus 12 B per bond with stress loading` |
| compared with the merge base; 2 ms a 120 Hz step while breaking, 3 ms with stress loading at 12 iterations, 0.1 ms for a 15-body dummy | `#132.0eeaf685 recorded for the budget window against the merge base, and on a reference Mac at rest the task's judge holds the wall's 120 Hz step under 2 ms while breaking, under 3 ms with stress loading at 12 iterations, and the 15-body dummy's under 0.1 ms` |

## Readings

- The wall is the first draft's `shotWallWorld`: 300 pieces, raised 0.5 m, anchored at its ends, two shots into the
  gap pieces; under `load: stress` at 12 iterations. Its checkpoints are taken every 10 steps over a 240-step bake with
  a `store`, so step 10, before the shots reach the wall, holds the intact wall.
- "Under 4 KB per active piece" reads as the design's "checkpoints grow about 4 KB per active piece": every kept
  checkpoint's bytes are at most the contact-loaded wall's checkpoint at step 10 (no piece active, no bond forces)
  plus 4,096 B for each piece active at its step (`breakables.wall.active[step]`), plus, under stress loading, 12 B for
  each of the fracture asset's bonds. Each loading's bake must release pieces at some kept checkpoint, so the budget is
  read while breaking.
- The step times are the task's: `physics-breakable` in a file under `benchmarks/tasks/`, run by
  `node benchmarks/physics.mjs breakable`, with targets `wall_step_ms` 2, `stress_step_ms` 3,
  `checkpoint_bytes_per_piece` 4096, `stress_bytes_per_bond` 12 and `dummy_step_ms` 0.1, margin 0.5, naming #132 and
  this criterion. The lane's validator accepts the record against the merge base's. The task's own judge must judge
  those five targets at those limits.
- A timing reading is best effort: one reading, no waiting. Off a reference Mac at rest (`judgeLimit`'s rule) the
  second test is INCONCLUSIVE before anything is timed, and a judge that reads anything but PASS or FAIL is
  INCONCLUSIVE, never PASS.

## At the base

Both tests fail on named assertions (`BASE-FAILURE.txt`): the base builds no breakable, so the wall's bake isn't
`ok`, and `benchmarks/tasks/` holds no `physics-breakable` task.

## Running

Needs the first draft's `tests/acceptance/132/` beside this folder.

    PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 sh scripts/lease \
      node node_modules/vitest/vitest.mjs run --root tests/acceptance/132-redraft-ac13b --testTimeout=600000

`lane.json` runs the folder alone, its one file timed and slow.
