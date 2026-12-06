# Blind redraft of #2298's budget criterion under #4609: the license reading and the advisory step, timed

Criterion `#2298.bab2e4ed`: "Budgets, on the reference Mac in the local preflight: the license reading adds under 2 s
to the lint lane, and the advisory step takes under 30 s (both drafted, to be measured)".

Written blind at base `8bb1ff2e8` from: issue #2298's and #4609's bodies; the criterion text; `AGENTS.md`;
`docs/technical-design.md` and `docs/parallel-proof.md` (12a) as the brief names them; `scripts/licenses.mjs`,
`scripts/advisories.mjs`, `scripts/repo-rules.mjs` (`checkLicenses`), `scripts/lanes.mjs` (the lint lane and
`releaseLanes`), `scripts/open-issues.mjs`, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`,
`measureOnce`, `fingerprint`, `references`), `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/fetch-lock.json`;
and for conventions `tests/acceptance/1832/README.md` (the line form), `tests/acceptance/1830-redraft-4609/`,
`tests/acceptance/1411-redraft-4578/`, `tests/acceptance/3712/` and other suites' `twins.json`.

## Run

```sh
npx vitest run tests/acceptance/2298-redraft-4688/
npx tsc -p tests/acceptance/2298-redraft-4688 --noEmit
```

Nothing is built. Both timed surfaces are Node scripts of this checkout; no Rust binary is timed, so the release-build rule
(parallel proof 12a) has nothing to build here. The license reading runs `cargo metadata --locked --offline` itself, which
needs the registry already in cargo's cache.

## Expected values

| Test | Expected |
|---|---|
| `#2298.bab2e4ed ... the license reading adds under 2 s to the lint lane ...` | `judgeLimit` PASS with limit 2000 ms on five runs after one warm-up |
| `#2298.bab2e4ed ... the advisory step of the release preflight takes under 30 s ...` | `judgeLimit` PASS with limit 30000 ms on five runs after one warm-up |

FAIL fails the test. On a fit reference Mac (a `references` model, chip and memory; mains power; Low Power Mode off;
thermal state nominal; a macOS build) with every run's `idle` at 1000 or more, INCONCLUSIVE fails the test at its
`expect` on the verdict. Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.

## How each run is taken

- **License reading.** Each run is one child, `node license-reading.mjs <root> 3`, measured by `measureOnce` (follow off,
  as a run judged on time is). The child reads `licenses` from `scripts/repo-rules.json`, imports
  `scripts/licenses.mjs` and calls `licenseFindings(root, licenses)` three times, the call `checkLicenses` in
  `scripts/repo-rules.mjs` makes in the lint lane, and prints the time per reading. That per-reading time is the run.
  `run.idle` spans the whole child (node start, the import and three readings, each with its own `cargo metadata` over
  both Cargo workspaces and every installed `package.json`), so it spans well over 100 ms. A reading that reads BLOCKED
  (the locks can't be read offline here) skips `INCONCLUSIVE`; a FAIL finding is logged and still timed, since the whole
  reading ran.
- **Advisory step.** Each run is `node scripts/advisories.mjs` from the checkout's root, the release lane's own command,
  measured by `measureOnce`; `elapsedMs` is the run and `run.idle` spans it. The step gunzips and walks both pinned
  snapshot archives on every run, so it is far over 100 ms. `DEEP_OPEN_ISSUES` names a file in a temporary folder, as
  `scripts/lanes.mjs` does for a preflight run: the warm-up fetches the open issues once (only if an ignore row is used)
  and the five runs read that file, as the step does in a preflight where another lane fetched them first. A run that
  does not print the `NOTE advisories: ... is <repository> as committed <date>` line for both snapshots (a snapshot
  missing from the cache, or more than 14 days old, reads BLOCKED and matches nothing worth timing) skips
  `INCONCLUSIVE` with the step's output.

## How the load is pinned

At the top of `budgets.test.ts`, before `scripts/benchmark.mjs` is imported, `os.loadavg` (the CommonJS `node:os`
object) is replaced with one that answers four times the core count plus one, and `module.syncBuiltinESMExports()`
carries it into `node:os`'s ESM exports. `os.cpus()` is untouched, so `idleMark`/`idleSince` read the real cores' ticks.
Every `loads` reading `measureOnce` takes, and so every `judgeLimit` call, sees a load above the cores. A judge that
decides by `idle` is unaffected; one that decides by the load reads INCONCLUSIVE, and on a fit Mac the test fails.

## Wrong program

`twins/decides-by-load/lines.json` replaces the three lines of `judgeLimit` that read `idle` with one that marks a run
loaded when its load at start or end is at or above `cpus().length` (or missing), ignoring `idle`. With the planted load,
both tests read INCONCLUSIVE from it and, on a fit reference Mac, fail at the `expect(verdict.status ...).toBe('PASS')`.
Off a fit reference Mac they skip `INCONCLUSIVE` under it as on the change: the twin can only be shown failing on one.

## Readings where the issue leaves a choice

- "Adds under 2 s to the lint lane" is read as the time of the license reading itself, `licenseFindings` over the
  checkout as `checkLicenses` calls it, not the lint lane's wall time with and without it: the lint lane's other steps
  (clippy, fmt) take minutes and vary by far more than 2 s, so a difference of two lane runs couldn't be judged. The
  config read and the `licenses.mjs` import (a few milliseconds) fall inside the child's total but are spread over the
  three readings.
- "In the local preflight" is read as the same commands on the same checkout and machine, run alone (`lane.json`), not
  inside a whole preflight run.
- The criterion's limits are drafted; the test judges the drafted 2 s and 30 s.

## Wall time

Estimated on a reference Mac: the license test about 20 to 40 s (six children of three readings), the advisory test
one to three minutes (six steps over both archives), two `fingerprint()` calls. Bounded at 330 s and 780 s.

## What this suite does not prove

- That the advisory step's time holds with a used ignore row and no reachable `gh`: offline, `openIssues` fails fast and
  the step reads BLOCKED for that row after matching; the run is still timed in full.
- Machines other than a fit reference Mac: there both tests skip `INCONCLUSIVE`, never pass.
