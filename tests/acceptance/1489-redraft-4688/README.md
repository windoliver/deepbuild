# #1489 blind redraft (4688): 200 animations at 60 px keep UI-thread p99 under 3 ms

A blind redraft of the timing criterion of #1489 (Animated images as a frame source), written under #4609's rule for a
timing judge: every budget is judged by `judgeLimit` in `scripts/benchmark.mjs` with each run's `loads` and `idle`, and
a run is loaded by the cores it left idle, never by the one-minute load.

## What was read

- The issue's body (#1489) and #4609's body, and the criterion text with its ID.
- `docs/technical-design.md` (How we know version 0 works: Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md` (12a), `docs/canvas-primitives.md` (Image `image@1`: video frames),
  `AGENTS.md`.
- Source in the export: `crates/deep-marks-render` (`live`, its request in `src/live.rs`, the per-frame `ui_ms` and
  `animations` report in `src/macos.rs` and `src/macos/animated.rs`, `Timing` in `src/asset.rs`),
  `crates/deep-images/src/animated.rs` (how a GIF's delays are probed), `scripts/benchmark.mjs` (`judgeLimit`,
  `idleMark`, `idleSince`, `fingerprint`), `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, and, for conventions
  only (nothing imported), `tests/acceptance/1486`, `tests/acceptance/262-redraft-1830`, `tests/acceptance/4609`,
  `tests/acceptance/2627` and `tests/acceptance/1832/README.md` (the line form).

## How to run

```sh
npx vitest run tests/acceptance/1489-redraft-4688/
```

The test builds `cargo build --locked --release --bin deep-canvas-render` (package `deep-marks-render`, default
features; a no-op when the release binary is fresh), copies the binary out of `target/`, and drives
`deep-canvas-render live` on one JSON line per run. It needs macOS (GPUI's offscreen Metal renderer) and judges only on a
fit reference Mac; anywhere else it skips with a message starting `INCONCLUSIVE`. Expected wall time on a reference Mac
with a fresh build: about 2 minutes (a warm-up and five runs of about 12 to 15 s each, plus making 200 GIFs and the
fingerprint reads); a cold release build adds its own time, bounded at 14 minutes. The lane runs it alone
(`lane.json`).

## The criterion and what is expected

| ID | Criterion | Test | Expected |
|---|---|---|---|
| `#1489.17043bb4` | 200 animations at 60 px keep UI-thread p99 under 3 ms | `animations.test.ts` | five runs after a warm-up, each run's p99 of the UI thread's per-frame time over 600 frames, judged against 3 ms by `judgeLimit`: PASS |

Each run: 200 distinct animated GIFs (60 × 60 px, 10 frames, each frame's delay 100 ms, looping) in a flat store named
by sha256; one board of 200 `image@1` items, each a 60 × 60 u tile with `frames: {loop: true}`, on a 20 × 10 grid at a
64 u pitch, so all 200 lie in one 1280 × 640 view at zoom 1; `deep-canvas-render live` opens it, then draws 600 move
frames on the real 60 Hz clock with the document time advancing one 60 Hz frame each (t = (k + 1) × 11,760,000
flicks). The reading is the nearest-rank p99 of those 600 frames' `ui_ms` (the UI thread's CPU time from one frame's
start to the next's).

Every run, the warm-up included, must also show the animations playing, or the test fails before any timing is judged:
600 move frames; every one reports all 200 items under `animations`; each item asks for the frame its delays put at that
frame's t (floor(t ÷ 100 ms) mod 10); and over the run each item draws all 10 of its frames.

## The timing rule (#4609)

- Each timed run is one `deep-canvas-render live` process, about 11 s or more (600 frames at 60 Hz plus its open and
  settle), so every run lasts far over the 100 ms the idle counters need. `idle` is `idleSince(idleMark())` taken just
  before the process starts and just after it exits.
- The load is pinned in the test's own process, the one whose `judgeLimit` decides: `os.loadavg` is replaced with one
  that reads twice the core count plus one, and `syncBuiltinESMExports()` is called before `scripts/benchmark.mjs` is
  imported; `os.cpus()` stays real, so `idleMark`/`idleSince` read the kernel's per-core counters. Each run's `loads`
  are that planted reading at its start and end. A judge that decides by the load reads every run loaded; one that
  decides by `idle` does not.
- Whether this machine can judge is asked of the judge itself: `judgeLimit` on five runs of 1 against a limit of 1, with
  the fingerprint, loads of 0 and two cores idle per run, reads PASS only on a fit reference Mac (mains, Low Power Mode
  off, thermal state nominal). Asked before the build (not fit: skip, `INCONCLUSIVE`) and again with the fingerprint
  taken after the runs.
- Verdicts: FAIL fails. BLOCKED fails. On a fit reference Mac with every run's `idle` at 1000 or more, anything but PASS
  (INCONCLUSIVE included) fails at the assertion on the verdict. Otherwise INCONCLUSIVE skips with a message starting
  `INCONCLUSIVE`.

## Wrong programs

`twins.json` names one twin for `#1489.17043bb4`:

- `decides-by-load` (`twins/decides-by-load/lines.json`, line form): `judgeLimit` in `scripts/benchmark.mjs` calls a
  run loaded when its one-minute load at start or end is at or above the core count (`cpus().length`), and ignores
  `idle`. Under it the probe with loads of 0 still reads the machine fit, but the deciding call, given the planted load,
  reads INCONCLUSIVE, so on a fit reference Mac the test fails at its assertion on the verdict.

## Readings where the issue leaves a choice

- "Animations": animated GIFs (the issue's own format first), each its own file, so 200 frame sources are live at once
  rather than one shared. Source size 60 × 60 px, drawn at 60 px ("at 60 px"), 10 frames of 100 ms (the issue's
  "100 ms GIF"), looping.
- "UI-thread p99": the p99 of `deep-canvas-render live`'s per-frame `ui_ms` over the frames in which the animations play
  (the move phase), as #1486's live view reports and reads it; one p99 per run, five runs judged.
- 600 frames (10 s, ten laps of each animation) per run; the issue gives no frame count.
- The same store serves every run; the warm-up run is the one that meets it cold.

## What this does not test

- Nothing about the issue's other criteria (memory held, wakeups, reduced motion, seek).
- The criterion is judged on a fit reference Mac only; anywhere else the test is a reading that skips as INCONCLUSIVE.
- Only the decides-by-load twin is a wrong program here; no planted renderer that slows the UI thread is written.
