# Blind redraft of #162's budget criterion under #4609's rule

Criterion `#162.30ea626f`: "Budgets, on the reference Mac in the local preflight, compared with the merge base:
exporting a 200-item title with 2,000 keys takes under 1 s, and importing a 1 MB Lottie file takes under 2 s and under
200 MB".

## What I read

Issue #162 and #4609's body as saved for this job; at the base export (main at `98d8c9d0e`): `AGENTS.md`,
`GLOSSARY.md`, `docs/technical-design.md` "How we know version 0 works" (Dogfooding, Wrong programs, "Failing on an
assertion", Criteria to tests), `docs/parallel-proof.md` 12a, `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`,
`references`, `idleMark`/`idleSince`, `measureOnce`), `tests/acceptance/1832/README.md` (line twins),
`benchmarks/tasks/0143-lottie-export.json` and its workload in `benchmarks/canvas.mjs`,
`crates/deep-show/src/export/lottie.rs` (the receipt's `timing.wall`), `packages/jobs/import/index.ts`,
`packages/jobs/import/tool/lottie.mjs` (the import job's tool protocol) and the fixture
`packages/jobs/import/fixtures/loader.json`. Nothing is imported from another suite.

## How to run

```sh
node --test tests/acceptance/162-redraft-4688/export.test.mjs
node --test tests/acceptance/162-redraft-4688/import.test.mjs
```

Each file runs alone (`lane.json`). No hub, no network. `export.test.mjs` first builds the release binary as the base's
benchmarks do (`cargo build --locked --release -p deep-show --bin deep-show` in the checkout, then
`target/release/deep-show`); a timed result never comes from a debug build. A failed build throws `BLOCKED`.

## Surfaces

- **Export:** `target/release/deep-show run`, one JSON scenario on stdin: a `deep show` call with the title, then an
  `export` call with `video: {codec: lottie}` and `lottie: {container: json, images: embed}`, as the budget task
  `lottie-export` drives it. The reading is the reply's `receipt.timing.wall`, in ms. The run is checked to be a real
  export: outcome `exported`, the file written, holding layers.
- **Import:** the import job's Lottie tool as the job API runs it, `node packages/jobs/import/tool/lottie.mjs` with one
  `{params: {from: lottie, look: generated}, inputs: {file}}` request on stdin. The readings are the process's wall
  time and peak RSS (`/usr/bin/time` through `measureOnce`). Its answer line, base64 document, report and look, runs
  past the 32 MiB `measureOnce` captures from a pipe, so the shell sends the tool's stdout to a file in the run's
  scratch folder, read after the run; stderr is still captured. The run is checked to have written a document with an
  item per layer or more.
- **Judge:** `judgeLimit` imported from `scripts/benchmark.mjs`, with `{limit, runs, fingerprint, loads, idle}`;
  `fingerprint()` and `references` from the same module. Each run is one `measureOnce(..., follow = false)` call, so its
  `idle` is `run.idle` (`idleMark()` before, `idleSince(mark)` after) and its `loads` entry `{start: run.loadStart, end:
  run.loadEnd}`.

## Readings where the issue leaves a choice

- **The title:** a camera and 200 `rect@1` items, each with ten Bézier keys on its x (2,000 keys) over 4 s at 30 fps,
  the shape of the `lottie-export` budget task. Text items are left out: the criterion counts items and keys.
- **"Takes" for the export:** the receipt's `timing.wall` (the export with its fidelity check), not the process start.
  The idle reading covers the whole `deep-show` process, which holds the export.
- **"1 MB":** a generated Lottie 1.0.1 file of at least 1,048,576 bytes and under 1.1 × that (both readings of MB are
  met): shape layers, each a rounded rect and a fill in one of four literal colors, its position keyed 60 times with
  spatial tangents and Bézier easing. About 200 layers.
- **"Takes" and "under 200 MB" for the import:** the tool process's wall time and peak RSS, Node start and module load
  included, as the job runs it. MB is 10^6 bytes, the stricter reading: the limit is 200,000,000 bytes. The output
  checks the hub runs after the tool are not timed.
- **Runs:** one warm-up run, then five, each one process. Every run lasts well over 100 ms (a release `deep-show` export
  with a 20-frame fidelity check; a Node start compiling a 21 MB WebAssembly module), so no run was enlarged.
- **"Compared with the merge base":** #162's merge base has no Lottie export or import (the budget task's
  `initialReason` says so), so its side is null, as 12a records for a task the base lacks, and the criterion reduces to
  the absolute limits judged here. The scheduled budget window's comparison is the task's, not these tests'.
- **The load is pinned:** `helpers.mjs` sets `os.loadavg` to four times the machine's cores and calls
  `syncBuiltinESMExports()` in the test process, which is where `measureOnce` reads the loads; `os.cpus()` stays real.
  Every run checks that its loads read the planted value, or it is BLOCKED.

## Expected values and outcomes

- Export: five `timing.wall` readings, PASS when all are at or under 1,000 ms.
- Import: five wall times at or under 2,000 ms and five peak RSS readings at or under 200,000,000 bytes.
- PASS under the judge passes. FAIL fails at an assertion whose message starts `FAIL`. A run that doesn't complete, or
  a BLOCKED judge, throws `BLOCKED`.
- Off a fit reference Mac (model, chip and memory of a reference Mac, mains power, Low Power Mode off, thermal state
  nominal, a macOS build), or with any run's `idle` under 1,000 or unread, the test is skipped with a reason starting
  `INCONCLUSIVE`. On a fit reference Mac with every `idle` at 1,000 or more, an INCONCLUSIVE judge fails an assertion
  starting `FAIL`.
- Each run's reading, idle, loads and peak bytes, the machine and each verdict are printed.

## Wrong program

`twins/load-decides/lines.json` replaces the three lines of `judgeLimit` that read `idle` with three that read `loads`:
a run whose load at its start or end is at or above `cpus().length` is loaded, and `idle` is ignored. With the load
planted at four times the cores, it reads INCONCLUSIVE for every run, so on a fit reference Mac both tests fail at
their `FAIL` assertion. Off a fit reference Mac both tests skip as INCONCLUSIVE under either judge: the twin is shown
failing only on a reference Mac.

## Not proven here

- The scheduled budget window's record and its comparison with the merge base.
- The import's output checks' cost, and a Lottie file with other layer types (precomps, masks, text) at 1 MB.
