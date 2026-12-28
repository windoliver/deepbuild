# Blind redraft of #132's budget criterion (`#132.0eeaf685`)

Written from issue #132, the design sections it links (`node scripts/design-section.mjs --issue 132`: Breakable,
A timeline as data over a pinned backend, Check input: loop kinds, `soft@1`), AGENTS.md and base commit `9ed09eace`
("Merge pull request #4801 …"), by a job that never saw an implementation of #132. Read at the base: the first draft's
shared fixtures (`tests/acceptance/132/helpers.ts`, README and tsconfig, imported read only), `tests/acceptance/522/helpers.ts`
(`checkpointsOf`, `inconclusive`, `standing`, `load`), `tests/acceptance/524/helpers.ts` (`judgeTask`, `recordFailures`) and
its budget test, `scripts/benchmark.mjs` (`validateBudgets`, `judgeTargets`, `judgeLimit`), `scripts/budget-tasks.mjs`,
`benchmarks/physics.mjs` and `benchmarks/tasks/`. No other worktree, branch, stash or pull request was read.

## The criterion

"Budgets, on the reference Mac in the local preflight, compared with the merge base: a 300-piece wall steps in under
2 ms of CPU per 120 Hz step while breaking, or under 3 ms with stress loading at 12 iterations, its checkpoints stay
under 4 KB per active piece, plus 12 B per bond with stress loading, and a 15-body dummy steps in under 0.1 ms"

| Part | Test in `budgets.test.ts` |
|---|---|
| checkpoints under 4 KB per active piece, plus 12 B per bond under stress loading | `… the shot 300-piece wall's kept checkpoints stay under 4 KB per active piece, plus 12 B per bond under stress loading at 12 iterations` |
| compared with the merge base; the wall's, the stressed wall's and the dummy's steps on the reference Mac | `… recorded for the budget window against the merge base, and on a reference Mac at rest the breaking wall steps under 2 ms, under 3 ms with stress loading at 12 iterations, and the 15-body dummy under 0.1 ms` |

## Readings

- The world is the first draft's `shotWallWorld(load)`: the 300-piece wall raised 0.5 m with two shots into its
  bottom-centre pieces, baked 240 steps with `store` and `checkpoints: true`; under stress loading at 12 iterations.
- A kept checkpoint's size is its `state` bytes. At step k it may hold 4096 B for each of `active[k]` released pieces,
  for the breakable's unbroken rest and for each other body of the world (ground and the two shots), plus, under stress
  loading, 12 B for each bond of the fracture asset. A ring that keeps the whole pool of 300 piece bodies in every
  checkpoint fails this. At least one kept checkpoint must fall while pieces are released, or the wall isn't breaking.
- The record: the budget task `physics-breakable`, run by `node benchmarks/physics.mjs breakable`, with targets
  `wall_step_ms` 2, `stress_step_ms` 3, `checkpoint_bytes_per_piece` 4096, `stress_bytes_per_bond` 12 and
  `dummy_step_ms` 0.1 at margin 0.5, in a task file under `benchmarks/tasks/`, naming #132 and this criterion's ID, and
  accepted by the lane's validator against the merge base's budgets.
- Timing is one reading, best effort under load (AGENTS.md, Delivery). Off a reference Mac at rest
  (`scripts/benchmark.mjs` `judgeLimit`'s rule for the machine and load) the timed part is INCONCLUSIVE before anything
  is timed, never PASS; on one, the task's own judge must judge all five targets, a FAIL fails and anything but PASS is
  INCONCLUSIVE.

## Running

Copy the first draft's `helpers.ts`, `README.md` and `tsconfig.json` into `tests/acceptance/132/` if they aren't there
yet, then:

    PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 sh scripts/lease \
      node node_modules/vitest/vitest.mjs run --root tests/acceptance/132-redraft-ac13a --no-file-parallelism --testTimeout=7200000

`lane.json` runs the folder alone. `BASE-FAILURE.txt` is the run at the base.
