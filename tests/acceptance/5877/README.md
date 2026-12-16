# Acceptance tests for #5877: playtest replicas at once by the machine's cores and memory

Written first, blind, from issue #5877 (its Scope, Fields, six acceptance criteria and Proof line), the three design
sections it links (`node scripts/design-section.mjs --issue 5877`) and the base commit `acee732048`, by a job that saw
no implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## The surface

The fixture platformer is #1069's gap course (`GAP_COURSE`) played by its jumper with jitter, twenty runs at #1069's
seed, through the playtest extension installed in an extension host (#556's `openHub`). The host's replica is the hub's
own `Replicas` (`packages/hub/src/drive.ts`) over a real lease table (`openLeases`) and a real record, wired as
`core.ts` wires them; each call the host makes reaches `Replicas.play` with the session's name as `session`. Every
deep-drive process is the checkout's `target/debug/deep-drive` (#184's `env-plants` build).

Names the issue and design don't give, **mine**, the smallest these criteria need:

- `replicaLease(machine?: {performanceCores, freeMb})` exported from `packages/hub/src/drive.ts`: the replica lease
  kind with `match: 'pool(n)'`, `n = max(1, min(performanceCores - 2, floor(freeMb / 500)))`; with no argument it
  reads this machine. The hub declares it in place of `REPLICA_LEASE`. A test raises the bound "for the test alone" by
  the machine it passes (twenty at once is 22 performance cores).
- The playtest result's `at_once` (the issue's field), and the words saying why, which name memory when memory bounds it.
- `Replicas`' `plant` option names two wrong programs: `play-seeds-from-replica-index` (a run seeds from its replica's
  index) and `replica-lease-grants-all` (one session is granted every replica while another waits).
- The GPU lease is any lease whose kind names `gpu` in the lease table while the play runs.

## Per criterion

| Criterion | Test | Runs on |
|---|---|---|
| 1 equal at 1, 4, 20 | `ac1-ac5-counts.test.ts`, first test; twin: the planted replica-index run, second test | any machine cargo builds deep-drive on and the replica plays headless |
| 2 no GPU without frames | `ac2-gpu.test.ts`, first test (Linux: `/proc/<pid>/fd` device nodes; macOS: `ioreg` IOAccelerator clients); the frames half, second test | first: any; second: macOS, INCONCLUSIVE elsewhere |
| 3 reference Mac reading | `ac3-reference-mac.timed.test.ts`, prints the reading with the machine and `at_once` | macOS arm64, BLOCKED elsewhere |
| 4 sessions in turn | `ac4-turns.test.ts`, first test; twin: the planted lease, second test | any |
| 5 four cores grant two | `ac1-ac5-counts.test.ts`, last test | any |
| 6 memory for three | `ac6-memory.test.ts` | any |

Not covered here: criterion 6's "a replica that passes 500 MB is still refused as today" stays #124's
(`tests/acceptance/124/ac5-budgets.live.test.ts`); this suite adds no test for it.

## Run them

```sh
npm ci && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5877 --testTimeout=600000 --no-file-parallelism
```
