# #1431 redraft (after #4688): the gauges' reading cost, judged on idle cores

This is a blind redraft of one criterion of issue #1431. The timing judge works under #4609's rule: a run counts by the cores left idle over it, not by the one-minute load.

## What was read

- The issue's body, #4609's body, and the criterion text with its ID.
- `docs/technical-design.md`, the "How we know version 0 works" section. `docs/parallel-proof.md`, `AGENTS.md`, `GLOSSARY.md`.
- Source code in the export:
  - `crates/deep-gpu/src/footprint.rs`: `read`, which times the gauge loop as `gauges_ms`.
  - `crates/deep-app/src/footprint.rs`: `reading`, `each_minute`, `mirror`.
  - `crates/deep-canvas/src/gauge.rs`.
  - `crates/deep-replica/src/drive/{mod,memory}.rs` and `src/deep_drive.rs`: the `{"call": "footprint"}` call.
  - `benchmarks/replica.mjs`: how deep-drive is driven.
  - `scripts/benchmark.mjs`: `judgeLimit`, `idleMark`, `idleSince`, `fingerprint`.
- Other suites' conventions, from `1015-redraft-4644a`, `4291-redraft-4609`, `236-redraft-2956` and `1832/README.md` (the line form).

## How to run

```
npx vitest run tests/acceptance/1431-redraft-4688
```

This needs macOS, because deep-drive renders on macOS only. The test file runs
`cargo build --locked --release -p deep-replica --bin deep-drive` first. It then drives `target/release/deep-drive`, or the same binary under `$CARGO_TARGET_DIR`.

## The test: `#1431.77e19bb8`, "Reading the gauges costs under 1 ms a minute on the reference Mac"

- **Surface.** The release `deep-drive` process. A replica is launched on the default fixture, so the app's holders register their gauges. The test then sends `{"call": "footprint"}` calls. Each reply's `reading` comes from `deep_app::footprint::reading`, which is the function the app's once-a-minute `each_minute` reading uses. It carries `gauges` (asserted non-empty) and `gauges_ms`, the time `deep_gpu::footprint::read` spent reading every gauge.
- **Expected value.** The limit is 1 ms. The app takes one reading a minute (`each_minute`), so "1 ms a minute" means at most 1 ms for one reading's gauges.
- **Each run's value.** A run is `count` readings back to back. Its value is the mean `gauges_ms` over those readings, which is the cost of one reading, so the cost a minute. The slowest reading in each run is printed beside the mean but is not judged.
- **Runs last over 100 ms.** A warm-up of 200 readings comes first, and it measures one call's wall time. `count` is then set so that one run takes at least 500 ms of wall time, between 200 and 20,000 readings. Each footprint call also walks the heap's regions, so 200 calls alone take far more than 100 ms. Each run's wall time is printed.
- **Judging.** `judgeLimit` from `scripts/benchmark.mjs` is imported, never copied. It gets five runs after the warm-up, with `loads` (one `{start, end}` per run) and `idle` (`idleMark()` before each run and `idleSince(mark)` after it).
- **The load is pinned.** Before `scripts/benchmark.mjs` is imported, the test file replaces `os.loadavg` with a reading of 4 × cores + 1 and calls `module.syncBuiltinESMExports()`. Every load the judge could read, and every `loads` entry the test passes, is above the core count. `os.cpus()` is left alone, so `idle` stays real. The test asserts that the planted load is in effect.
- **Whether the machine is fit.** One more `judgeLimit` call asks only whether this machine is a fit reference Mac. It passes runs of 0 against a limit of 1, loads of 0, and every core idle. That call has `loads` and `idle` too. PASS means the judge's own fingerprint checks hold.
- **Verdicts.**
  - FAIL fails the test.
  - PASS passes it.
  - INCONCLUSIVE on a fit reference Mac where every run's `idle` is at least 1000 fails the test at `expect(verdict.status).toBe('PASS')`.
  - Any other INCONCLUSIVE skips with a message that starts `INCONCLUSIVE`.

## Wrong program

`twins/decides-by-load/lines.json` changes `judgeLimit` in `scripts/benchmark.mjs`. It replaces the three lines that check `idle` with lines that read a run as loaded when its load at start or end is at or above `cpus().length`. The changed judge ignores `idle`.

Under this twin, the machine-fit check still reads PASS, because its loads are 0. The real runs carry the planted load, so the judge reads INCONCLUSIVE. On a fit reference Mac, with the cores left idle, the test fails at its own `expect` on the verdict. It does not skip and it does not crash.

## Readings where the issue leaves a choice

- **"A minute" is one reading.** The app reads once a minute (`each_minute`), so the cost a minute is one reading's gauge time.
- **What "reading the gauges" covers.** It is the span `deep_gpu::footprint::read` reports as `gauges_ms`: listing every gauge and loading each one's entries and bytes. It does not cover the heap walk, the footprint and device reads, or the JSON encoding. The issue's design keeps the heap apart from the gauges, and `main.rs` says walking the heap takes milliseconds.
- **The value comes from the binary's own clock.** No external clock can separate the gauges from the heap walk inside one footprint call, so the value is the release binary's own report. A program that misreports `gauges_ms` would not be caught here.
- **A run's value is the mean reading.** The slowest reading is reported but not judged.

## What this suite does not prove

- **`mirror()` is not timed.** `deep_app::footprint::reading` first copies GPUI's renderer counts into the app's gauges (`mirror`), and that step happens before `gauges_ms` starts. No surface in the export times it on its own, and timing it would need a probe crate or a new field. This part of "reading the gauges" is open.
- **Only the replica is timed, not the app.** The replica is headless (GPUI's test platform), so its GPUI held counts and its gauges may be fewer than the windowed app's. The app's own `deep doctor` socket reading is not timed.
- **No planted slow gauge reader.** The criterion names no wrong program, and adding one would need a change outside this folder. The twin covers only the judge.
