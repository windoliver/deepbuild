# Blind redraft for #262: the budgets of the 500-series day (`#262.7859de09`)

A first draft, written blind from these sources only:

- issue #262's body, and its criterion `#262.7859de09`
- issue #4609's body: a timing run counts by the cores it left idle (`idle`), never by the one-minute load
- at the base commit `98d8c9d0e`: `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works,
  Failing on an assertion, Every task carries its own budgets), `docs/parallel-proof.md` (12a), `scripts/benchmark.mjs`
  (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`), `scripts/wait-ratchet.mjs`,
  `tests/acceptance/1832/README.md` (the line form of a twin), the public entries of `packages/extension-host`,
  `packages/record`, `packages/evidence`, `packages/asks` and `packages/supervisor`, the extension host's `series.ts`,
  `sources.ts` and `host.ts` (to find the surfaces: `readSource`, `tick`, `boundValues`), and the suites
  `tests/acceptance/2062/` and `1015-redraft-4644a/` for their conventions. No code is imported from another suite.

## The criterion

> Budgets, on the reference Mac in the local preflight, compared with the merge base: the 500-series day's batch files
> sum to under 60 MB of file bytes (4,320,000 values at 12 bytes is 51.84 MB); its 8,640 batch and 1,464 rollup events,
> with their indexes, add under 5 MB to the record, the driver's own events counted apart; a landed batch refreshes its
> 500 bound values in under 1 ms in all; a value at a past log position resolves in under 1 ms at p50, with p95 reported

One test, `budgets.test.ts`, named `#262.7859de09 budgets of the 500-series day: ...`. It holds all four budgets, so the
planted judge (below) fails the one test tagged with the ID.

## How to run

With the repo's Node (`.node-version`), from the repo root, on a reference Mac, alone:

```sh
npm ci
npx vitest run tests/acceptance/262-redraft-4688/budgets.test.ts --disable-console-intercept
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/262-redraft-4688/tsconfig.json
```

`--disable-console-intercept` keeps the printed readings (the batch bytes, the record bytes, each run's figure and the
p95 of past resolves) on a passing run. Estimated time: 5 to 10 minutes, nearly all of it the day's 8,640 calls through
the sandboxed plug-in, each followed by the host's tick; the ten timed runs take about 5 s. Not run by this job.

## The surface

`openExtensionHost` (`packages/extension-host`'s entry) on the real record (`openRecord`), evidence store
(`openEvidenceStore`), asks core and supervisor, one controlled clock, `recording: false` as the hub opens it. A test
plug-in `test/series` registers the polled source `ext.series.day` with `shape: 'series'`, a 5 s timeout and a quota
the day fits. The HTTP client is the test's: each call answers the 500 named values `s000` to `s499`, each a quarter
derived from the call's time and the series' index, so every value is known. The host's own interval timer is held for
its set-up only, so every tick is the test's, on its clock.

- **The day.** Calls at 00:00:00, 00:00:10, ... 23:59:50 on 2026-11-02 UTC, through `host.readSource`, each followed by
  `host.tick()`; then the clock at 24:00:10 and one more tick, so every window ending by 24:00:00 has closed.
- **Batch file bytes.** The `size` the evidence store gives for each call's batch file (`evidence.get(file).size`),
  summed at each land, before any retention runs. Limit: under 60,000,000 bytes. The names file, stored once for the
  set of names, is no batch file and isn't counted.
- **Record bytes.** The record is copied by `record.backup` just before the day and once it ends. In the end copy, the
  day's events of every kind but `reading.batch` and `reading.rollup` are deleted (the append-only triggers dropped in
  the copy only), and both copies are vacuumed. The added bytes are the end copy's size minus the start copy's,
  `recordSize` of the record's entry reading each. So the batch and rollup events count with every index entry they
  have and the `rollups` rows they project; the driver's own events, the calls' `source.called` and anything else, are
  counted apart. Limit: under 5,000,000 bytes. The counts 8,640 and 1,464 are asserted beside it.
- **Refresh.** After the day, each run lands batches 10 s apart on the clock, at least 50 and until 400 ms of wall
  time have passed (`RUN_FLOOR_MS`), and after each times `host.boundValues` for the 500 handles
  `reading:ext.series.day#sNNN`, live, and checks every value is the landed one. A run's figure is the mean time of its
  refreshes. Limit: 1 ms.
- **Past values.** Each run resolves at least 1,000 values and keeps going until 400 ms of wall time have passed, each
  one handle pinned (`{ log_pos }`) to a seeded pick of the day's
  batches from 01:00:00 on (files still kept), and checks each is that batch's value. A run's figure is its p50;
  its p95 is printed beside it. Limit: 1 ms.

## Timing

Each limit is judged by `scripts/benchmark.mjs`'s `judgeLimit`, imported from the repo: five runs after one untimed
warm-up run, each run's `loads` (`{ start, end }`, the one-minute load read at its start and end) and its `idle`
(`idleMark()` at its start, `idleSince(mark)` at its end) passed beside it in order, and `fingerprint()` read after the
runs. Each run lasts at least 400 ms of wall time, well over the 100 ms under which `idleSince` reads null.

The load is planted: for the ten timed runs `os.loadavg` answers twice the core count plus one (patched in the test's
process, `syncBuiltinESMExports()` called), and the test reads its `loads` from it. `os.cpus()` stays real, so `idle`
is real.

- PASS on both limits passes.
- FAIL on either fails at an assertion whose message starts `FAIL`. BLOCKED fails too.
- INCONCLUSIVE on a fit reference Mac (the model, chip and memory of one of `references`, mains power, Low Power Mode
  off, thermal state nominal, a macOS build) with every run's `idle` at 1000 or more fails at an assertion saying the
  judge read the load.
- Any other INCONCLUSIVE skips, its message starting `INCONCLUSIVE`, with the judge's reason and the runs.

The byte budgets and the counts are judged on any machine: they are counts of bytes, not timings.

## Wrong program

`twins.json` maps `#262.7859de09` to the line twin `judges-by-load`: in `scripts/benchmark.mjs`'s `judgeLimit`, the
three lines that read `idle` are replaced by four that read `loads` and call a run loaded when its load at start or end
is at or above `cpus().length`, ignoring `idle`. Under it, with the load planted above the cores, both limits read
INCONCLUSIVE, and on a fit reference Mac whose runs left a core idle the test fails at its assertion that the judge
read the load. Off a fit reference Mac, or with a run under one core idle, it skips there as it would on the right
program: the twin is proven only on a fit reference Mac.

## Readings where the issue leaves a choice

- **"In the local preflight".** The test is a timed file (`lane.json`), run alone; the preflight's timed lane runs it.
- **"Compared with the merge base".** The limits are absolute, so each is judged on this checkout alone; no merge-base
  side is measured. The budget window's regression against the merge base runs only the tasks of
  `benchmarks/budgets.json`, which this folder can't add to.
- **"The driver"**: whatever drives the day's calls. Here that is the test calling `readSource`; the day is not driven by
  a shown view's `while_shown` cadence, which would add `views/shown` traffic counted apart anyway. Every event of the
  day that is neither `reading.batch` nor `reading.rollup` is counted apart.
- **"With their indexes"**: every index entry of those events in the record, and the `rollups` projection's rows.
- **MB**: 1,000,000 bytes, as the issue's 51.84 MB for 51,840,000 bytes reads it.
- **"Refreshes its 500 bound values in under 1 ms in all"**: one `boundValues` call for the 500 handles after the land
  has returned, the land itself not timed; a run's figure is the mean of its refreshes.
- **"Resolves in under 1 ms at p50"**: one `boundValues` call for one handle pinned to a past batch's log position; the
  five runs' p50s are judged, each run's p95 reported, not judged.
- **The source's 5 s timeout** is a declaration the window-close rule reads; its `// deadline:` marker is on the
  constant it is written from, since the plug-in's text is a string.

## This return

The first draft ran once on the reference Mac (Mac18,1) and skipped INCONCLUSIVE on both limits: every run's `idle`
was null ("the cores weren't read"), its machine otherwise fit. Its runs were fixed counts, 50 refreshes at about
0.08 ms and 1,000 past resolves at about 0.065 ms, so each run lasted well under the 100 ms `idleSince` needs. Each
timed run now goes on, past the same least count, until 400 ms of wall time have passed, so `idle` is read and the
judge gives a reading. Nothing else changed: the criterion, the limits, the assertions, the planted load and the twin
are as they were.

## Checks this job ran

- `node --check` on `scripts/benchmark.mjs` with the twin laid in a scratch copy: valid. The twin's `find` matches one
  place.
- `tsc --noEmit -p tests/acceptance/262-redraft-4688/tsconfig.json`: no error of this folder's code but five TS2322
  errors where a package's type from this export meets the same type through `node_modules`, which in the export is a
  link to another checkout; `tests/acceptance/2062/` reads the same five there, and so do the packages' own files.
  In a checkout whose `node_modules` is its own, they don't arise.
- The test itself was not run.
