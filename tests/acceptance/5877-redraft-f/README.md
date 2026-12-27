# Acceptance tests for #5877, blind draft f: playtest runs in parallel under the replicas' lease

Written blind from issue #5877 (its Scope, Fields, six acceptance criteria and Proof line), its three design sections
(`node scripts/design-section.mjs --issue 5877`: Check input: playtest; Replica `deep_drive`; Parallel sessions and plan
limits) and the base commit `77dd5dfb16` (main, which already holds an implementation), for call shapes only. No other
draft of this suite, no PR and no branch of the issue was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft.

## The surface

- The hub's replicas: `Replicas` (`packages/hub/src/drive.ts`), each play a real `deep-drive` process, the checkout's
  debug build at `target/debug/deep-drive`. A missing build is BLOCKED.
- The extension host (`packages/extension-host`) with the playtest plug-in (`packages/checks/playtest`) installed and
  loaded, its replica the hub's `Replicas`, its lease table `openLeases` (`packages/leases`) on its own record, with the
  replica kind declared as the hub declares it. The piece is the playtest kit's maze (`kit.ts`, `pieces().maze`, the
  folder's built fixtures), played by the kit's policy bot (`pick` over the arrow, so each seed records its own track).
- The bound: `replicaLease()` read with the implementation's own machine readings, `DEEP_HUB_TEST_CORES` for the
  performance cores and `DEEP_TEST_MEMORY_AVAILABLE_FILE` for free memory. "Raised to twenty for the test alone" is a
  table whose replica kind is declared `pool(20)`.
- The lease record: `lease.acquired` and `lease.released` events in the record, read by SQL.
- A replica's GPU clients: on Linux the device files (`/dev/dri/*`, `/dev/nvidia*`, `/dev/kfd`) the `deep-drive`
  process holds open after its play, from `/proc/<pid>/fd`; on macOS `ioreg`'s `IOUserClientCreator` entries for its
  PID. Elsewhere INCONCLUSIVE.
- #184's maze player (`tests/acceptance/184/fixtures/maze-player`, read only) makes single plays with and without
  frames, since every playtest run asks for its first frame.

The nearest platformer fixture at the base, #1069's side-form course, gates on macOS, and these rows must run on any
machine, so AC1, AC4 and AC5 play the kit's maze instead. "A replica that passes 500 MB is still refused as today": no refusal of a replica
by its own memory was found at the base; this draft reads it as the lease refusing a fourth replica when memory is free
for three, so no replica gets less than its 500 MB.

## Run them

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-replica --bin deep-drive
node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/5877-redraft-f --testTimeout=3000000 --no-file-parallelism
```

A twin is applied by replacing each `find` with its `wrong` in the named file, running the row's test, and restoring
the file (`git checkout -- <file>`).

## Criteria

Readings on the Spark (Linux), units 5877f-1 and 5877f-2, 2026-12-19, at `77dd5dfb16`; the suite type-checks.

| Criterion | Test | Twin | Runs on | Base | Twin |
|---|---|---|---|---|---|
| #5877.302e4cb6 one, four and twenty at once equal; planted replica-index seed fails naming the run | `ac1-counts.test.ts` | `run-seeds-from-replica-index` (drive.ts adds the replica's slot to the seed with no plant named) | any machine | pass | fails at its assertion, naming runs ("bot 0 run 1: track ...", already at four at once) |
| #5877.5627d6fa no frames: no GPU lease, no GPU device; frames: the lease | `ac2-gpu.test.ts` (lease record; GPU clients) | `gpu-lease-without-frames` (plays.ts takes the GPU lease whatever the frames) | any machine; the device reading on Linux or macOS | pass, both tests | the lease test fails at its assertion, naming the GPU lease the frameless run took |
| #5877.8eb02909 reference Mac: twenty runs of 120 s under 60 s, each replica within 20% of one alone, recorded | `ac3-mac.timed.test.ts` | `plays-one-at-a-time` (the host grants one at once) | the reference Mac only; elsewhere INCONCLUSIVE | INCONCLUSIVE on the Spark; Mac not run | not run (Mac only) |
| #5877.98cd357e two sessions take turns, neither waits longer than one run; planted one-session lease fails naming the wait | `ac4-turns.test.ts` | `lease-grants-one-session-every-replica` (host.ts passes one holder always) | any machine | pass | fails at its assertion: "waited 1007 ms while the other held a replica, longer than one run's 258 ms" |
| #5877.60f47343 four performance cores grant two; results equal twenty at once | `ac5-four-cores.test.ts` | `cores-less-one` (the bound takes cores less one) | any machine | pass | fails at its assertion: pool(3), not pool(2) |
| #5877.f070621c memory for three grants three, names count and why | `ac6-memory.test.ts` "names the count" | `replica-takes-400-mb` (the bound counts a replica as 400 MB) | any machine | pass | fails at its assertion: pool(4), not pool(3) |
| #5877.f070621c a replica past 500 MB is still refused | `ac6-memory.test.ts` "fourth replica" | `pool-one-past-bound` (the kind's pool and cap one past its bound) | any machine | pass | fails at its assertion: the fourth replica is granted |
