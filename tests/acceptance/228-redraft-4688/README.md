# Acceptance test for #228's budget criterion, under #4609's idle rule

A first draft, blind, from these sources only: issue #228's body, issue #4609's body, the criterion's text, and the
base export at main `98d8c9d0e` (no folder of #228's own suite in it). In the export: `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works: Wrong programs, Dogfooding, Failing on an assertion, Criteria
to tests, Load, Every task carries its own budgets), `docs/parallel-proof.md` (12a), `docs/canvas-primitives.md` (Path
`path@1`: around and angle), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`,
`idleSince`, `measureOnce`), `scripts/lanes-lists.mjs` (lane files), `scripts/proof-runs.mjs` (how a twin proves a
test), `tests/acceptance/1832/README.md` (the line form), and for the surface
`crates/deep-canvas-marks/src/annotate.rs`, `crates/deep-marks-render/src/annotations.rs`,
`crates/deep-marks-render/src/raster/path_answer.rs`, `crates/deep-marks-render/src/lib.rs` (the `path` line), with
`tests/acceptance/160/` and `tests/acceptance/4609/` for conventions. No helper is imported from another suite.

| ID | Test | Wrong programs (`twins.json`) |
|---|---|---|
| `#228.b54d92c7` | `budgets.test.mjs` (one test) | `judge-reads-load`, `brace-rebuilds-every-frame` |

## Run

```sh
npm ci                                                  # once, if node_modules is missing
node --test tests/acceptance/228-redraft-4688/budgets.test.mjs
```

The test builds `deep-canvas-render` itself (`cargo build --locked --bin deep-canvas-render`, a debug build, as #160's
suite does) and fails if it can't. It runs alone (`lane.json`): it times work and reads the cores left idle.

Run time: the build (minutes cold, seconds warm), then one warm-up run and five timed runs of one `deep-canvas-render
path` process each, five lines a run (3 × 61 still-play frames and 2 × 240 timed frames): about 10 to 60 s after the
build on a reference Mac (an estimate; nothing was run here). Off a fit reference Mac only the warm-up run is made.

## What it does

Surface: `deep-canvas-render path`, one JSON line per item, `timing: true`. Each frame reports `rebuilt` and
`build_ms` (the binary's own time for the item's build, the annotation's lowering included; 0 when nothing was
rebuilt).

Each run, in one process:

1. **Still frames gain no work.** One document with a brace around `r0`, a box (gap 8, radius 6) around `r1` and `r2`,
   and an angle mark between the crossing paths `la` and `lb`. `r0`, `r1` and `la` slide 60, 60 and 40 u in x over
   0 to 1 s; nothing moves after. Played at 30 fps over 0 to 2 s (61 frames), for each of `brace`, `box` and `angle`:
   frames 1 to 29 (a target moved) must each say `rebuilt: true`, so a mark that never rebuilds can't pass, and frames
   31 to 60 (after the last move at frame 30) must each say `rebuilt: false` with `build_ms` 0. A failure names the
   item and its first still frame that did work.
2. **16 targets against one.** Two documents with the same 16 rects, each sliding 500 u in x over 10 s: a brace around
   `t0` only, and a brace around all 16. Played at 60 fps for 240 frames, every frame after the first must rebuild with
   `build_ms` above 0. The run's figure is the median `build_ms` of frames 10 to 239 over 16 targets divided by the
   same over one target.

The five runs' ratios go to `judgeLimit({ limit: 20, runs, fingerprint: fingerprint(), loads, idle })`, imported from
`scripts/benchmark.mjs`, with each run's `{ start, end }` one-minute load and its `idleSince(idleMark())` over that
run, in run order. A run is one whole process, well over 100 ms.

**The pinned load.** The test process patches `os.loadavg` to answer 2 × cores + 1 and calls
`syncBuiltinESMExports()`, so the `loads` it passes and any load the judge could read sit above the cores, while
`os.cpus()` stays real. Verdicts:

- PASS passes.
- FAIL fails at an assertion starting `FAIL`.
- INCONCLUSIVE on a fit reference Mac (as `judgeLimit` reads `fingerprint()` against `references`: model, chip and
  memory, mains power, Low Power Mode off, thermal state nominal, a macOS build) with every run's `idle` >= 1000 fails
  at an assertion saying the judge read the load.
- INCONCLUSIVE for any other reason (a run with `idle` under 1000 or unread) skips with a message starting
  `INCONCLUSIVE`, the readings attached.
- Off a fit reference Mac the test makes the warm-up run, with every assertion of steps 1 and 2, then skips with a
  message starting `INCONCLUSIVE` and the warm-up's ratio as a reading.
- BLOCKED (five finite readings missing) fails.

## Wrong programs

Kept as lines (`twins/<name>/lines.json`, the form of `tests/acceptance/1832/README.md`); each `find` matches one place
in the base file.

- `judge-reads-load` (`scripts/benchmark.mjs`): `judgeLimit`'s three idle lines become a load reading: INCONCLUSIVE
  when any run's load at start or end is at or above `cpus().length`, and `idle` ignored. With the planted load, the
  test fails at its "judge read the load" assertion on a fit reference Mac.
- `brace-rebuilds-every-frame` (`crates/deep-canvas-marks/src/annotate.rs`): in `lower`, a kept drawing is reused only
  when the annotation is not a brace, so a brace rebuilds every frame. The still play's brace then reports
  `rebuilt: true` in frame 31 on, and the test fails at the still-frame assertion naming `brace`. This is the
  criterion's own plant; it fails on any machine, since step 1 runs before the reference-Mac gate.

## Readings made where the sources leave a choice

- **The second twin.** The brief asks for the load twin; the criterion also names a planted brace that rebuilds every
  frame, so `twins.json` maps the ID to both. The load twin fails the test; the brace twin fails it too.
- **One test.** The criterion's parts share one figure and one plant, so one test makes both checks in every run and
  goes through `judgeLimit` once.
- **Compared with the merge base.** The criterion's limits are relative within one build (no work in a still frame;
  a ratio of 20 between two rebuilds of the same build), so the test judges them on the build under test. Comparing
  numbers against the merge base is the budget window's (parallel proof 12a); this test doesn't run the merge base.
- **What "work" is.** A still frame's work is `rebuilt` and `build_ms` from the `path` line, the surface's own report
  of whether the item's annotation and tessellation were rebuilt in that frame.
- **The figure.** The median `build_ms` per rebuilding frame over 16 targets against over one, the 16 targets and
  their motion the same in both documents, so only the brace's target list differs.
- **Debug build.** Like #160's budget tests, the test times a debug build; both sides of the ratio are the same build.
- **Still and moving frames.** Frame 30 (the last move, t = 1 s) is neither asserted moving nor still, as the motion
  ends on it.
- **`lane.json`'s `timed`.** The brief says repo paths; `scripts/lanes-lists.mjs` reads `timed` names relative to the
  suite's folder and drops a lane file whose names don't resolve there, so it lists `budgets.test.mjs`.

## Checks made in drafting

`node --check` on `budgets.test.mjs` and on `scripts/benchmark.mjs` with `judge-reads-load` laid: both parse. The file
is JavaScript, so no `tsconfig.json`. The Rust twin was not compiled (no build was allowed). Nothing was run.
