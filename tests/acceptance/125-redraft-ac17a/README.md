# #125's AC17, its timed half, drafted blind (redraft a)

Criterion `#125.19f0b411` (AC17): "Budgets, on the reference Mac in the local preflight, compared with the merge base: a
generation job adds under 1 s of overhead to the provider's own time, polls at most once every 5 s or as Retry-After
says, and stores a 50 MB result in under 2 s". The ID is the first 8 hex digits of the SHA-256 of that text, recomputed
from the issue as it reads now.

This redraft holds the two timed limits: under 1 s of overhead and a 50 MB result stored in under 2 s. The poll rule
and the provider's own time are not here; other tests hold the polls. The merge-base comparison through
`benchmarks/budgets.json` and the perf lane isn't here either: the merge base has no generation job, so these two limits
are absolute, as the criterion states them.

Drafted at base `1c55869618feab0f3be243530e77e1e0ed6185f5`, by a job that saw no implementation of #125.

## What was read

AGENTS.md (Proof); issue #125's body and its 18 criteria; `node scripts/design-section.mjs --issue 125` (Generation
job among them); the owner's surface brief for #125's blind parts, its "Budgets (part P, AC17)" section the surface
here; `scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`, `idleMark`, `idleSince`); the header comments of
`scripts/loads-lint.mjs` and `scripts/wait-ratchet.mjs`; `scripts/lanes-lists.mjs` (what a `lane.json` holds);
`../4236-redraft-ac6/` (a timing redraft); `../509/budgets.test.ts` (#509's budgets test). The shared harness of
#125's blind part P, imported read only: `../125/jobs/helpers.ts` (`openWorld`, the loopback provider, `stored`),
`../125/jobs/judges.ts` (`timedRun`, `fiftyMegabytes`) and `../125/jobs/gltf.ts`.

## The test

`ac17-budgets.test.ts`, one file, run alone (`lane.json`: timing). One world for both tests: a real hub with
`deepbuild/meshgen` installed from a copy of `packages/jobs/meshgen` pointed at a loopback provider, its secret given,
and a standing rule for `gen-hosted@1.0.0`. Each test makes one warm-up mesh run, then five, each through `deep_job`
in `deep mcp`, with `idleMark()` before and `idleSince()` after each run and the one-minute load at its start and end,
judged by `judgeLimit` with this machine's `fingerprint()`. Every run has its own prompt, so its own key, and the
provider delivers new bytes each time; a run must be done, must reach the provider with its own submit, poll and
download (so no cache hit), and must leave the delivered .glb in the evidence store by its hash. FAIL fails;
INCONCLUSIVE (off the reference Macs, on battery, Low Power Mode, a thermal state not nominal, a run that left under one
core idle) throws `INCONCLUSIVE:`, never passing.

- **Under 1 s of overhead**: the provider delivers the harness's character .glb. A run's reading is its wall time from
  deep_job's request to its reply, less the time from the provider receiving the submit to its answering the last poll
  `succeeded`, less the time of each download, in seconds, against 1.
- **A 50 MB result stored in under 2 s**: the provider delivers the harness's 1,024 × 1,024 grid .glb (about 50.4 MB,
  at least 50,000,000 bytes). A run's reading is the time from the download's last byte leaving the provider to
  deep_job's reply, in seconds, against 2.

## Surfaces beyond the brief (mine)

- Each run's delivered .glb is the harness's own with its scene renamed for that run, so no two runs deliver the same
  bytes and no run is helped by a hash the store already holds.
- 50 MB is read as 50,000,000 bytes.

## How to run

At the base, `npm ci`, then `scripts/lease npm run build --workspaces`, then:

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/125-redraft-ac17a --testTimeout=3600000 --hookTimeout=3600000
```

`BASE-FAILURE.txt` records the run at the base.
