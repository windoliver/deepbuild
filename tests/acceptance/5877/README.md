# Acceptance tests for #5877: playtest runs as many replicas at once as the machine allows

Written blind from issue #5877, the three design sections it links (`node scripts/design-section.mjs --issue 5877`) and
the base commit `acee732048`. No implementation, other branch or earlier draft was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft.

## The surface

`stage.ts` builds the hub's replica path the way `packages/hub/src/core.ts` builds it at the base. It has the record,
`openLeases` with the core's `CORES` and memory, `REPLICA_LEASE` declared on it, `Replicas` from `drive.ts` over that
table, and an extension host that has the playtest extension installed. The host is given the hub's `replica` (the
`Replicas` play, with the piece resolved) and the lease table `leases`. Each stage sets the machine readings the hub
already takes for tests before it imports the hub's modules again (`vi.resetModules`). Those readings are
`DEEP_HUB_TEST_CORES` (performance cores), plus `DEEP_HUB_TEST_MEM_MB` and `DEEP_TEST_MEMORY_AVAILABLE_FILE` (free memory
in MB). Every `deep-drive` process is the real one (`target/debug/deep-drive`, #184's `env-plants` build). The stage
only watches it: the spawn is wrapped to learn the PID, and the process's GPU clients are read at its ready line and at
its reply. On Linux that reading is `/proc/<pid>/fd` on `/dev/dri`, `/dev/nvidia*` and `/dev/kfd`. On macOS it is
`ioreg` user clients of an AGX or IOGPU accelerator that the PID created.

The fixture platformer is #1069's gap course with the jumper (`keep`, `courseInput`, `lockedSide`): 20 runs, seed
1069, 720 steps.

Names that are this job's own, which the implementation provides:

- the plant `replica-index-seed` (a run seeds from its replica's index), given to `Replicas` and `openLeases`;
- the plant `lease-grants-one-session-every-replica`, given to the same;
- the result's `at_once` (named by the issue) and the word `memory` somewhere in the result when memory bounds it.

The lease's bound with these readings: 3 cores gives 1, 6 gives 4, 4 gives 2, 22 cores with 100,000 MB free gives
20, and 22 cores with 1,700 MB free gives 3.

## Criteria

| Criterion | Test | Planted twin | Runs on |
|---|---|---|---|
| 1. Equal results at 1, 4 and 20 at once | `ac1-ac5-equal-results.test.ts`, first test | same file, second test: `replica-index-seed` at 20 differs and fails, naming the run | any machine whose replica plays |
| 2. No frames, no GPU device or GPU lease | `ac2-no-gpu.test.ts`, first test | the frames run in the second test (macOS only) | any machine whose replica plays; frames on macOS |
| 3. Reference Mac reading | `ac3-reference-mac.timed.test.ts` (timed) | none | the reference Mac; `INCONCLUSIVE` elsewhere |
| 4. Two sessions granted in turn | `ac4-turns.test.ts`, first test | same file, second test: `lease-grants-one-session-every-replica` fails, naming the wait | any machine whose replica plays |
| 5. Four performance cores grant two, equal by hash | `ac1-ac5-equal-results.test.ts`, third test | none named | any machine whose replica plays |
| 6. Memory for three grants three, says why | `ac6-memory.test.ts` | none named | any machine whose replica plays |

`playsHere` fails `BLOCKED:` first when the replica can't play on this machine. At the base, deep-drive's main runs
only on macOS. Nothing here waits for real time. Criterion 4's wait is judged by the order of events (a whole run of
the other session started and ended inside a stretch where this session had no play in flight), not by a clock.

Not covered: criterion 6's "a replica that passes 500 MB is still refused as today". The base shows no such refusal
that this job could find to call. Criterion 2's "a run with frames holds the lease as today" is read only as the
process's GPU clients, because the base's replica takes no GPU lease that a test could read.

## Run them

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5877 --testTimeout=5400000 --no-file-parallelism
```
