# Acceptance tests for #5877, redraft c: playtest runs as many replicas at once as the lease grants

Written blind from issue #5877, the three design sections it links and the base `acee732048`. Nobody saw an
implementation. Not to be edited (AGENTS.md, Proof); a dispute goes to another blind redraft.

## The surface

`helpers.ts` `openStage(machine)` builds the hub's own replica path in this process. The hub's `Replicas` and
`REPLICA_LEASE` (packages/hub/src/drive.ts) run over a kernel lease table (`openLeases`) that declares
`REPLICA_LEASE` the way the core does. The extension host installs, checks and loads the playtest extension with
that table as `leases` and `Replicas.play` as its `replica`, and a check runs through `runCheck`. The machine is
the hub's test-only readings: `DEEP_HUB_TEST_CORES` stands for the performance cores and
`DEEP_TEST_MEMORY_AVAILABLE_FILE` for the free memory. Both are set before the hub's modules are imported fresh.
Each session has its own `Replicas` and its own recording view of the one shared table, and the tests judge what
was asked, granted and released from that record.

The fixture piece is #184's maze from `184-redraft-3442-maze` (its WAT, assembled by #533's assembler), played by a
seeded arrow policy so that a run's seed shapes its track. The issue names "the fixture platformer". This suite
uses the maze because it is the smallest real piece that the replica plays without #939's side-form toolchain.

Planted wrong programs live in the test harness. `seeds-from-replica-index` adds the index of the replica slot a
play takes to its seed. `grants-one-session-every-replica` holds session 1's replica leases until session 0's
playtest ends.

## Per criterion

| AC | File | Where | Planted twin |
|----|------|-------|--------------|
| 1 equal hashes at 1, 4, 20 | ac1-equal-at-any-count.test.ts | any machine deep-drive builds and plays on (BLOCKED, naming why, where it doesn't) | seeds-from-replica-index must fail, naming `bot 0 run i` |
| 2 no GPU without frames | ac2-no-gpu-without-frames.test.ts | macOS (ioreg `IOUserClientCreator`) or Linux (`/proc/<pid>/fd` → `/dev/dri`, `/dev/nvidia*`); INCONCLUSIVE elsewhere | control: the same process holds a GPU client once it draws a frame |
| 3 reference-Mac reading | ac3-reference-mac.timed.test.ts (timed) | the reference Mac only; INCONCLUSIVE elsewhere | none named |
| 4 two sessions in turn | ac4-two-sessions-in-turn.test.ts | any machine deep-drive plays on | grants-one-session-every-replica must fail, naming the wait |
| 5 four cores grant two | ac5-four-cores.test.ts | any machine deep-drive plays on | none named |
| 6 memory for three | ac6-memory-for-three.test.ts | any machine deep-drive plays on | the 500 MB refusal part is INCONCLUSIVE: no surface named |

## Run them

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5877-redraft-c --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5877-redraft-c/tsconfig.json
```
