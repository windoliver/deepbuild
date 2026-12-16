# Acceptance tests for #5626: a read at many times frames only what its paths need (criteria 1 and 2)

Written first, blind, from issue #5626, the design section `node scripts/design-section.mjs --issue 5626` prints (Check
input: extension reads), AGENTS.md and the base commit `8b475f2e82` ("Merge pull request #5753 …"), by a job that never
saw an implementation. At the base, only these were read: `tests/acceptance/3607/` (its board, helpers, hub, lane.json,
twins.json, README), `tests/acceptance/535/helpers.ts` (the `deep-show run` harness and builds),
`tests/acceptance/405/helpers.ts` (`judgeLimit`, `load`), `packages/checks/circuit/` (what `circuit.drawn` asks
`deep.canvas.read`), the `deep.canvas.read` case of `packages/extension-host/src/host.ts`, `crates/deep-show/src/query.rs`
(how `deep_query` reads paths at times) and the scenario's `planted` names in `crates/deep-show/src/main.rs`. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## How to run

```sh
scripts/lease npm ci
scripts/lease npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5626 --testTimeout=600000 --no-file-parallelism
```

## The board

#3607's budget circuit: #3604's `GRID` (64 nodes, 128 parts) at 1,000 steps a second as the logic item `power`, drawn
by `circuit.diagram@1` from `packs/circuit-2.1.0` in a 1840 × 1000 diagram (../3607's `documentOf`), `x1` flipped at
steps 2, 4 … 200: 100 changes of the closed set over 202 steps. Its 101 times are step 0 and steps 2 … 200, read as
`"<k/1000>s"`, the times `circuit.drawn` reads. Every state and arrow field is `items/<id>/adjust/opacity` for each
derived `diagram.open.<i>`, `diagram.closed.<i>`, `diagram.at_a.<i>`, `diagram.at_b.<i>` and `diagram.arrow.<w>` in
the `deep_show` expansion.

## The criteria, their tests and their twins

| Criterion | ID | File | Tests |
|---|---|---|---|
| 1 same values and keys | `#5626.81b8ea4a` | `ac01-same.test.ts` | 2: one `deep_query` of every field with `at` the 101 times and the track returns, at each time, a number and a key equal to a `deep_query` of that one time and to `eval` at that step (a whole frame); the planted twin's read differs |
| 1 a third of main's time | `#5626.81b8ea4a` | `ac01-third.test.ts` | 1, timed: main's `deep-show` built from `8b475f2e82` (unpacked by `git archive` into `target/acceptance-5626-main`) and this build each time the read, as one run showing and reading the board less one run showing it; this build's under a third of main's, one reading, printed with the load at its start and end |
| 2 `circuit.drawn` under 1 s | `#5626.efc7d808` (`#3607.e5bf416e`) | `ac02-drawn.test.ts` | 1, timed: as ../3607's `ac07-budget.test.ts`: five runs after one unmeasured in ../3607's hub, each passing and holding 101 steps, judged by `judgeLimit` with each run's load; FAIL fails, anything but PASS is INCONCLUSIVE |

### Planted program (`twins.json`)

| Twin | Criterion | How it is reached | Its wrong behaviour | It must fail with |
|---|---|---|---|---|
| `frame_skips_needed_op` | 1 | the scenario's `planted: "frame_skips_needed_op"` on the many-times read | a frame asked for paths skips an op one of them depends on | values or keys that differ from the unplanted whole frames |

## Readings

- "As before" and "a whole frame at each time" are read as an unplanted `deep_query` of one time and an `eval` at that
  step, in this build; the time of "main" is the base commit `8b475f2e82` this suite was drawn at, not whatever main is
  when it runs, so the comparison still means something once the fix lands.
- A read's time is the difference of two whole `deep-show run`s, so process start, the pack install and the board's
  expansion count against neither side.
