# #5877 acceptance tests (redraft d)

The surface: the hub's replica lease `REPLICA_LEASE` (packages/hub/src/drive.ts), read after the test-only machine
readings `DEEP_HUB_TEST_CORES` (performance cores) and `DEEP_TEST_MEMORY_AVAILABLE_FILE` (free memory in MB) are set
and the hub's modules are loaded fresh; declared by `core` in a real lease table as the core declares it; the hub's
`Replicas.play` over that table as the extension host's `replica`, with the same table as the host's `leases`, as the
core opens them; and the playtest extension installed, checked and loaded in that host, playing #1069's side-view
course (the fixture platformer) with its jumper bot, twenty runs.

| Criterion | Test | Planted twin | Runs on |
|---|---|---|---|
| Equal results at 1, 4 and 20 at once | ac1-equal.test.ts | `DEEP_HUB_PLANT`-style plant `run-seeds-from-replica-index`, given to the hub's `Replicas` and the host | any machine whose deep-drive plays |
| No frames: no GPU device, no GPU lease | ac2-gpu.test.ts | the frames run, which holds both | any machine whose deep-drive plays |
| Reference Mac reading | ac3-reference-mac.timed.test.ts (timed) | none | the reference Mac; elsewhere INCONCLUSIVE |
| Two sessions granted in turn | ac4-two-sessions.test.ts | plant `lease-grants-one-session-every-replica` | any machine whose deep-drive plays |
| Four performance cores grant two | ac5-four-cores.test.ts | none | any machine whose deep-drive plays |
| Memory for three grants three | ac6-memory.test.ts | none | any machine whose deep-drive plays |

A play that a replica can't answer, such as deep-drive at the base on Linux, fails the test with the replica's
refusal, never a pass.
