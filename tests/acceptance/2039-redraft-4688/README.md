# #2039's budget sentence, blind redraft for #4609's timing rule

`budget.test.ts` tests the budget sentence of criterion `#2039.2e193c48` only: "Budgets, on the reference Mac in the
local preflight, compared with the merge base: the 500 rows add under 0.2 ms a frame (drafted, a target to be
measured)". The criterion's other sentences (one instanced draw for the atlas, the refusal of `slice` on
`place: cell`) have tests elsewhere and are not tested here.

## What was read

Issue #2039's body, issue #4609's body and the criterion text; in the export at `8bb1ff2e8`: `AGENTS.md`,
`docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` 12a, `scripts/benchmark.mjs`
(`idleMark`, `idleSince`, `judgeLimit`, `fingerprint`), `benchmarks/canvas.mjs` (how release builds are made and
timed), `crates/deep-gpu-layer/src/film.rs` (`film2d`: each frame's `gpu_ms` and `cpu_ms`, `store`),
`crates/deep-canvas-marks/src/atlas.rs` (the free row and `slice` fields), `crates/deep-marks-render/src/asset.rs`
(the store: files named by their bare SHA-256), and for conventions `../1832/README.md` (the line form), `../4609/`,
`../4291-redraft2-merge-base/`, `../2032-redraft-ac8/`, `../2031/helpers.ts`, `../467/helpers.ts`, `../1653/`,
`../535/` and `../262-redraft-1830/`. Nothing is imported from another suite: `helpers.ts` here holds the builds,
the merge base, the PNG writer, the documents and the `deep-gpu run` driver.

## How to run

`npx vitest run tests/acceptance/2039-redraft-4688/` on the reference Mac in the local preflight (alone, as
`lane.json` says), with `origin/main` fetched; `npx tsc -p tests/acceptance/2039-redraft-4688 --noEmit` type-checks it.

## The test

`#2039.2e193c48 500 sliced free rows from one atlas add under 0.2 ms a frame over the merge base's frame, ...`

- **Builds.** This checkout's `deep-gpu` by `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, as
  `benchmarks/canvas.mjs` builds its release binaries, copied out of `target/release`. The merge base is
  `git merge-base HEAD origin/main`, exported with `git archive` into
  `<target>/acceptance-2039-redraft-4688-base/src-<rev>` and built the same way with its own `CARGO_TARGET_DIR`
  (`<target>/acceptance-2039-redraft-4688-base/target`, kept between runs so only the workspace's crates rebuild when
  the merge base moves). No merge base, or a merge base that doesn't build, is `BLOCKED` and fails.
- **Documents.** The atlas: a PNG of two 24 × 24 px cells, padding 1, each with an 8 px border in one color and its
  middle in another. `framed`: 1920 × 1080 u, one `marks@1` set `frames` with `mark: image`, `place: free`, the atlas
  with `cell [24, 24]`, `slice` 8 on each side and nothing else (so edges and centre stretch and the centre draws: the
  issue's default), and 500 rows on whole units, 20 across and 25 down, x = 110 + 85 i, y = 60 + 40 j, each
  `w` 200 and `h` 96 (f32 columns), tile 0, angle 0, scale 1: "500 such rows" as the first criterion's 200 × 96 u row.
  `plain`: the same document without the set. Both hold `tick`, an 8 u rect moved by a keyed channel, so every frame
  is drawn anew.
- **A frame's cost.** `deep-gpu run` with `film2d` (look `clean`, 60 fps, 120 frames from frame 0, the atlas from
  `store`): each frame's `gpu_ms + cpu_ms`, the frame's whole work on the GPU and the CPU; a side's reading is the
  median of its 120 frames.
- **Warm-up.** One film of `framed` and `plain` by this build and one of `plain` by the merge base's, printed and not
  judged. This build's first `framed` frame must hash apart from its first `plain` frame (the rows draw); a build that
  refuses or ignores `slice` fails here.
- **Five runs.** Each run films `plain` with the merge base's binary and `framed` with this build's, in alternating
  order, and reads `framed`'s median less `plain`'s at the merge base (below 0 read as 0): what the 500 rows add to the
  merge base's frame. Limit 0.2 ms.
- **Judge.** `judgeLimit` from `scripts/benchmark.mjs`, imported, never copied, with `limit`, `runs`, `fingerprint`,
  `loads` and `idle`.

### Each run's idle reading spans well over 100 ms

`bench.idleMark()` is taken before a run's first `deep-gpu run` process starts and `bench.idleSince(mark)` after its
second ends. Each process opens a Metal window and plays 120 frames, so a run is two process starts and 240 frames,
seconds long, far past the 100 ms floor.

### How the load is pinned

At the top of `budget.test.ts`, before `scripts/benchmark.mjs` is imported, the process's own `node:os` (through
`createRequire`) gets `loadavg` returning the core count plus 8, and `module.syncBuiltinESMExports()` carries it to
every ESM import of `node:os`. `cpus()` is not touched, so `idleMark` and `idleSince` read the kernel's real ticks.
Each run's `loads` entry is read from that planted `loadavg` at the run's start and end, so the judge that decides is
given a one-minute load above the cores on every run: a judge that decides by the load reads INCONCLUSIVE, one that
decides by `idle` does not.

### Verdicts

- First, the judge's own fingerprint checks, asked through `judgeLimit` (five 0 ms runs against 1 ms, loads 0, every
  core idle): anything but PASS skips `INCONCLUSIVE` before any build. Off macOS, and a `deep-gpu` that answers
  `unsupported_platform`, skip `INCONCLUSIVE` too.
- FAIL fails.
- With that check still PASS after the runs and every run's `idle` at 1000 or more, the verdict must be PASS: an
  INCONCLUSIVE there is a failure at the `expect` on the verdict, never a skip.
- Otherwise (a run with idle under 1000 or unread, a machine gone unfit), INCONCLUSIVE skips with a message starting
  `INCONCLUSIVE`. PASS passes.

## Wrong program

`twins.json` maps `#2039.2e193c48` to `decides-by-load`, a line twin (`twins/decides-by-load/lines.json`) of
`scripts/benchmark.mjs`: the three lines of `judgeLimit` that read each run's `idle` become three that read each run's
`loads`, calling a run loaded when its one-minute load at start or end is at or above `cpus().length`, and ignoring
`idle`. Under it, on a fit reference Mac with a core idle over every run, the planted load makes the verdict
INCONCLUSIVE and the test fails at `expect(verdict.status, …).toBe('PASS')`. The find matches once in the export's
file and the edited file passes `node --check`.

## Readings where the issue leaves a choice

- **"Compared with the merge base: the 500 rows add".** Read as this build's frame with the 500 rows less the merge
  base's frame of the same document without them, per run. The merge base may not know `slice`, so it is never asked
  to draw the rows; any cost the change adds to the rest of the frame counts against the budget too.
- **"A frame".** The app window's 2D frame as `film2d` times it, GPU and CPU time summed per frame (an upper bound
  where they overlap), the median of 120 frames per side.
- **"500 such rows".** The first criterion's row (24 × 24 px cell, `slice` 8 on each side, 200 × 96 u, whole units,
  angle 0, scale 1) 500 times from one atlas, with the issue's default fill.

## Wall time

On a reference Mac with both targets warm: two incremental release builds (seconds to a minute or two), then two
`deep-gpu run` processes for the warm-up and ten for the runs, a few seconds each: about 3 to 5 minutes. A cold merge
base target (the first run on a machine) builds `deep-gpu`'s whole release dependency tree once, which I estimate at
10 to 15 minutes on a Mac17,10; then the folder can come near the 18-minute mark that one time. The workload the
criterion names is kept as it is.

## Not tested here

The criterion's other sentences: the 500 rows in one instanced draw for their atlas, and the refusal of `slice` on
`place: cell` naming the set. Nothing here was run: no build, no test, no `tsc` (the export has no `node_modules`).
