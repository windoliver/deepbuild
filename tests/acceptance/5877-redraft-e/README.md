# Acceptance tests for #5877: playtest runs in parallel, as many replicas as the machine allows

Written blind from issue #5877, the three design sections it links (Check input: playtest; Replica `deep_drive`;
Parallel sessions and plan limits) and the base commit `acee732048`, by a job that saw no implementation.

## The surface

`stage.ts` builds what the hub builds, from the base's own parts: a lease table (`openLeases`) with env-local's kinds
and `REPLICA_LEASE` declared as `core.ts` declares them, a `Replicas` (packages/hub/src/drive.ts) per session playing
`target/debug/deep-drive`, and an extension host with the playtest extension installed, checked and loaded (#556's
`openHub`), whose replica is that `Replicas`. The machine is read through the hub's test-only readings:
`DEEP_HUB_TEST_CORES` for the performance cores and `DEEP_TEST_MEMORY_AVAILABLE_FILE` for the free memory, with the
modules imported afresh for each stage. The fixture platformer is #1069's gap course and jumper, twenty runs.

If the implementation computes the replicas' lease's bound somewhere the stage doesn't reach (outside `drive.ts`'s
`REPLICA_LEASE`, `hub-shared.ts`'s readings or the extension host's replica), that is a dispute for a blind redraft.

## Criteria

| Criterion | Test | Planted twin | Runs on |
| --- | --- | --- | --- |
| 1. Equal runs at one, four and twenty at once | `equal-results.test.ts` (bound 1, 4 and 20 by free memory, 22 cores) | the replica's seed taken from its slot index, which must fail naming `bot 0 run i` | any machine whose deep-drive plays |
| 2. No frames, no GPU | `no-gpu.test.ts`: the lease record holds no `gpu` grant for a no-frame play and one for a play with frames; the replica process's GPU clients (DRM fdinfo on Linux, IOAccelerator user clients on macOS) are zero after a no-frame play | the play with frames is the reader's twin: if it shows no client, the zero is INCONCLUSIVE | any machine; the device reading needs a GPU reader |
| 3. Reference Mac reading | `twenty-runs.timed.test.ts`, timed | none named | the reference Mac only, INCONCLUSIVE elsewhere |
| 4. Two sessions granted in turn | `two-sessions.test.ts`, bound 4 | a lease that holds session b's asks until session a's playtest ends, which must fail naming b's wait | any machine whose deep-drive plays |
| 5. Four performance cores grant two | `equal-results.test.ts`, second describe | none named | any machine whose deep-drive plays |
| 6. Memory for three grants three | `memory-three.test.ts` | none named | any machine whose deep-drive plays |

Not covered: criterion 6's "a replica that passes 500 MB is still refused as today" — no refusal of a replica over
500 MB was found at the base to hold the implementation to.

At the base, deep-drive's main is macOS-only, so off macOS every play fails; that is not a pass.
