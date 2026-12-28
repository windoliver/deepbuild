# Acceptance tests for #5877, blind redraft b: playtest runs as many replicas at once as the machine allows

Written blind from issue #5877, the three design sections it links (`node scripts/design-section.mjs --issue 5877`)
and the base commit `acee732048`; no implementation, branch or earlier draft was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof).

## The surface

`stage.ts` wires the hub's own pieces the way `packages/hub/src/core.ts` does: a record, the lease table
(`openLeases`) with env-local's kinds and the replica lease from `packages/hub/src/drive.ts` (`REPLICA_LEASE`, a kind or
a function returning one), and the hub's `Replicas`, whose `play` an extension host (#556's `openHub`) uses as its
replica for `deep.canvas.play`. The machine's readings are the test-only ones the hub already takes:
`DEEP_HUB_TEST_CORES` for the performance cores and `DEEP_TEST_MEMORY_AVAILABLE_FILE` for the free memory, set before
the hub's modules are imported afresh. The lease's bound is read from the declared kind's `pool(n)`; the count granted
from the playtest result's `at_once`. Each play carries its `session`. The planted twins are hub plants handed to both
`Replicas` and the lease table: `run-seeds-from-replica-index` and `replica-lease-grants-one-session-every-replica`.
The fixture platformer is #1069's gap course played by jumpers at jitter 15, twenty runs.

## Criteria

| Criterion | Test | Planted twin | Runs on |
|---|---|---|---|
| 1 equal results at 1, 4, 20 at once | equal-results.test.ts, first test (cores 3, 6, 22) | same file, planted run seeding from its replica index, names `bot 0 run N` | any machine that runs deep-drive |
| 2 no frames, no GPU | no-frames-no-gpu.test.ts: the replica's GPU clients (`/proc/<pid>/fd` on Linux, `ioreg` on macOS), and the lease record's `lease.acquired` of kind gpu | none named | any machine that runs deep-drive |
| 3 reference Mac reading | reference-mac.timed.test.ts (timed), prints `#5877 reading: {machine, cores, at_once, ...}` | none named | the reference Mac only, else INCONCLUSIVE |
| 4 two sessions in turn | two-sessions.test.ts, ordered by play entry and return, no clock | same file, the planted lease, names the wait | any machine that runs deep-drive |
| 5 four cores grant two | equal-results.test.ts, second describe | none named | any machine that runs deep-drive |
| 6 memory for three grants three | memory-bound.test.ts | none named | any machine that runs deep-drive |

Not covered: criterion 6's "a replica that passes 500 MB is still refused as today": the base names no such refusal
this job could find a surface for. Where deep-drive builds but doesn't run (its main is macOS-only at the base), a play
answers `unavailable` and the test ends INCONCLUSIVE, never a pass.

## Run them

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5877-redraft-b --testTimeout=5400000 --no-file-parallelism
```
