# #125's budget criterion, timed half, blind redraft `ac17b`

Written blind at base `1c55869618fe` for AC17 `#125.19f0b411`: "Budgets, on the reference Mac in the local preflight,
compared with the merge base: a generation job adds under 1 s of overhead to the provider's own time, polls at most once
every 5 s or as Retry-After says, and stores a 50 MB result in under 2 s". This folder holds the timed half: the 1 s
overhead and the 2 s store. The poll rule and the perf lane's task in `benchmarks/budgets.json` are other tests'. Nothing
of #125's implementation was read.

## What was read

`AGENTS.md` (Proof); issue #125's body and comment; `node scripts/design-section.mjs --issue 125` (Blocks for extensions
that do real work, Generation job, Device gate, capture and export, Asset: licences through jobs, Check input: loop
kinds, Asset: meshes, Check input: asset kinds: painted light); the owner's surface brief for #125's blind parts, its
"Budgets (part P, AC17)" section above all; `scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`, `idleMark`,
`idleSince`, the reference Macs); the header comments of `scripts/loads-lint.mjs` and `scripts/wait-ratchet.mjs`;
`../4236-redraft-ac6b/` (a timing redraft); `../509/budgets.test.ts`. Part P's shared harness, read only and imported:
`../125/jobs/helpers.ts` (`openWorld`, `defaultScript`, `stored`), `../125/jobs/judges.ts` (`timedRun`,
`fiftyMegabytes`) and `../125/jobs/gltf.ts` (`unpackGlb`, `packGlb`).

## The world

One real hub world from `openWorld()`: a hub started with `deep hub run`, `deep mcp` beside it, `packages/jobs/meshgen`
copied with its provider pointed at the harness's loopback provider and installed with `deep install`, the secret
`hosted_key` given through `DEEP_HUB_TEST_SECRETS`, and a standing rule of $1 a run for `gen-hosted@1.0.0`, so a $0.40
mesh run needs no ask. Each run is one `deep_job {op: run, kind: mesh}` call with its own prompt, so no run is a cache
hit or a join. Both tests share the world.

## Tests (`budgets.test.ts`)

| Test | What it measures |
| --- | --- |
| `AC17 #125.19f0b411 a mesh generation job adds under 1 s of overhead to the provider's own time …` | The provider delivers the harness's character `.glb`, its task `succeeded` at the first poll. A run's overhead is `timedRun`'s wall time from deep_job's request to its reply, less the provider's own time (from its receiving the submit to its last `succeeded` poll) and less each download's time at the provider. Limit 1 s. |
| `AC17 #125.19f0b411 a mesh generation job stores a 50 MB result in under 2 s …` | The provider delivers the harness's `fiftyMegabytes()` grid, 50,381,732 bytes (50 MB, 48.0 MiB), its node renamed per run so each run's result has its own hash. A run's time is `timedRun`'s from the download's last byte at the provider to deep_job's reply; the evidence store must then hold the result by its SHA-256. Limit 2 s. |

Both: one warm-up run, then five, each with the one-minute load at its start and end and `idleSince(idleMark())` over
it, judged by `judgeLimit` with `fingerprint()`. Every run must reply `done`. FAIL fails. INCONCLUSIVE throws
`INCONCLUSIVE: …` and BLOCKED throws `BLOCKED: …`, never a pass: off the reference Macs, on battery, Low Power Mode,
thermal state not nominal, or a run that left under one core idle.

"Compared with the merge base" is read as the perf lane's comparison: the merge base has no generation job to time, and
both limits are absolute, so this half judges each limit on this checkout alone.

## Wrong programs

No planted twin: a timing budget's wrong program is a slow one. A job that waits a fixed second before its first poll
reads over 1 s of overhead; one that hashes or validates the 50 MB result several times over reads over 2 s.

## Running

`npm ci`, `scripts/lease npm run build --workspaces`, then `node scripts/throttle.mjs test --wait 60 -- npx vitest run
--root tests/acceptance/125-redraft-ac17b --testTimeout=3600000 --hookTimeout=3600000`. It runs alone (`lane.json`). At
the base both tests fail for the expected reason, no `deepbuild/meshgen` plug-in: `BASE-FAILURE.txt`.
