# Blind redraft of #365's budget criterion under #4609

`#365.db4ac3e6`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a source call adds
under 5 ms beyond the network; a store query over 100,000 rows takes under 10 ms at p95; schedules fire within 1 s; each
plug-in's store stays within its declared quota"

Written blind, from the issue's body, #4609's body (the rule the timing follows: a run is loaded by the cores it left
idle, never by the one-minute load), the criterion and the base export. The implementing agent doesn't edit these
files; a dispute goes to a blind redraft (design: Dogfooding).

## What I read

- issue #365 and #4609, as handed to this job
- `docs/technical-design.md`: How we know version 0 works (Load, Wrong programs, Dogfooding), the timing rule under
  the edit guard
- `docs/parallel-proof.md`: section 3 (placement) and 12a (budget windows, the reading rule for "in the local
  preflight")
- `AGENTS.md`, `tests/acceptance/1832/README.md` (the line form)
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`), `scripts/budget-tasks.mjs`
- `benchmarks/plugin-blocks.mjs` and `benchmarks/tasks/0114`, `0115`, `0117` (the window's tasks for this criterion),
  for how a package is loaded in the extension host
- `packages/extension-host/src/index.ts`, `host.ts` (`deep.store` and its quota, `deep.store.put/get/list`,
  `readSource`, `callAction`, `runs`, the hub timer), `schedules.ts`, `schedule-types.ts`, `runtime/deep.mjs`,
  `runtime/runner.mjs`
- for conventions only: `tests/acceptance/236-redraft-2956/` (its test, driver, `lane.json`, twin)

## How to run

```sh
npm ci                       # once, if node_modules is missing
npm run build --workspaces   # the driver loads packages/*/dist
node node_modules/vitest/vitest.mjs run --root tests/acceptance/365-redraft-4688
```

The one file runs its three tests one after another. Each spawns `node blocks.mjs <task>` once; the driver opens a
record, the asks core, the supervisor, project trust and the extension host in a temp folder (`dh365r-*`, removed at
its end), installs and loads one package `probe/probe`, does one warm-up run and five timed runs, and prints one JSON
line: `runs`, `idle` (one `idleSince(idleMark())` reading per run, thousandths of a core), and `detail`. The only network
is an HTTP server on 127.0.0.1 behind the host's `http` client, the boundary the repo doesn't own.

## The tests and their expected values

| Test | Timed run | Reading per run | Limit |
|---|---|---|---|
| source call | 100 reads of a polled source (freshness 1 ms, 3 ms apart, each read checked to make exactly one network call) | mean of (time of `readSource`) minus (time spent inside the `http` client) | 5 ms |
| store query | one read action looking up random keys among 100,000 rows with `deep.store.get` from inside the package, at least 2,000 lookups and at least 300 ms | p95 of the lookups, each timed inside the package | 10 ms |
| schedules fire | three firings of a schedule `every: 1000` on the real clock | the latest of the three, from its run's `due` slot (`host.runs`) to the job's start, `Date.now()` in the package | 1000 ms |

The store test also checks, before judging time, the quota: the store is declared with `quota.bytes` equal to the JSON
bytes of its 100,000 items; after they are put the store holds 100,000 items whose bytes are at most the quota, and one
more put is refused.

Each verdict is `judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle })`:

- PASS passes. FAIL fails. BLOCKED throws, as does a driver that doesn't finish.
- INCONCLUSIVE on a fit reference Mac (a model, chip and memory in `references`, mains power, Low Power Mode off,
  thermal state nominal, a macOS build) with every run's `idle` >= 1000 fails: the judge read the load.
- Any other INCONCLUSIVE (not a fit reference Mac, a run under one core idle, cores not read) skips, the reason
  starting `INCONCLUSIVE`.

## The pinned load

At the top of `budgets.test.ts`, the process that calls `judgeLimit`, `os.loadavg` is replaced by a function returning
the machine's core count plus 8, and `syncBuiltinESMExports()` is called. `os.cpus()` stays real, so the driver's idle
readings are the kernel's. The `loads` passed are those planted readings, taken before and after the driver runs. A
judge that reads the load calls every run loaded; only `idle` can make the verdict.

## The wrong program

`twins.json` maps `#365.db4ac3e6` to `twins/judge-reads-the-load/lines.json`, a line twin of `scripts/benchmark.mjs`:
the three lines of `judgeLimit` that read `idle` are replaced by three that read `loads`, calling a run loaded when its
load's `start` or `end` is at or above `cpus().length`, and ignore `idle`. Its `find` matches one place in the export's
file; the result passes `node --check`. Under it, on a fit reference Mac whose runs each left a core or more idle,
every one of the three tests reads INCONCLUSIVE from the planted load and fails at its assertion. The twin touches no
file under `tests/`.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The absolute limits are what these tests judge, on the change. The comparison of
  each task's p50 and peak memory with the merge base is the budget window's (`benchmarks/tasks/0114`, `0115`, `0117`,
  parallel-proof 12a), not a timed test's; requirement 6 needs every tagged test to fail under the judge twin, which a
  budgets-file check would not. Not proven here.
- **"A source call adds under 5 ms beyond the network":** the mean over a run's 100 calls of the host's time around a
  call less the time inside its HTTP client, on 127.0.0.1.
- **"A store query":** a lookup by key with `deep.store.get` from inside a loaded package, over a store of 100,000
  items, p95 over each run's lookups.
- **"Schedules fire within 1 s":** a job starts within 1 s of the slot its run is recorded for, the worst of three
  firings per run. A firing more than 1 s late fails it.
- **"Stays within its declared quota":** one store, declared with a quota in bytes (`deep.store(kind, { quota: { bytes
  } })`), filled to exactly it: what it holds never exceeds it and a put past it is refused. This part isn't a timing;
  it is asserted in the store test before the timing verdict, so the tagged test still fails under the twin.

## What this suite does not prove

- The merge-base comparison, above.
- More than one plug-in's quota, a cron schedule, or a source over the real network.
- Runs off a fit reference Mac skip as INCONCLUSIVE; the criterion stays open until a run on one.

Not run here: this job neither builds nor runs tests. `node --check` passed on `blocks.mjs` and on the twin's result;
`tsc` wasn't run (the export has no `node_modules`).
