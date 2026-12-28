# #1184 budget, blind redraft under #4609's timing rule

The blind redraft of #1184's budget criterion. It times the reading lens and its card the way the base's own benchmark
task does, and has the base's judge decide on each run's idle cores.

## What was read

- The body of issue #1184 and of issue #4609 (the timing rule), and the criterion text with its ID.
- In the base: `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works) and
  `docs/parallel-proof.md` (12a). Also `docs/adr/0042-a-reading-lens-on-text-in-an-inset.md`, `scripts/benchmark.mjs`
  (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `benchmarks/reading-lens.mjs`, `benchmarks/canvas.mjs` (`runs`,
  `release`, `once`, `judge`), `benchmarks/canvas-judge.mjs`, `benchmarks/tasks/0202-canvas-reading-lens.json`, and
  `crates/deep-canvas-scene3d/src/reading.rs`, `src/inset.rs` (`named_frame`) and `src/scene.rs` (`Camera::project`).
  `crates/deep-gpu-layer/src/view3d.rs` and `views.rs` (`lensed`, `passes_ms`) and `scripts/loads-lint.mjs` too. Other
  suites' conventions came from `tests/acceptance/4291-redraft-4609`, `1830-redraft-4609`, `506`, `1051` and the line form
  in `tests/acceptance/1832/README.md`.
- `tests/acceptance/1184/` was taken out of the export, and this suite reads nothing from it.

## How to run

```
npx vitest run tests/acceptance/1184-redraft-4688
```

The suite runs on macOS only and needs cargo. `lane.json` runs it alone as a timed file.

## Criterion and expected values

- **#1184.87533a37**: "Budget, on the reference Mac in the local preflight: the lens and its card add under 0.3 ms GPU
  and 0.2 ms CPU a frame to the showpiece class."
  - `budget.test.ts`, first test: the judge's `lens_gpu_ms` verdict is PASS, with limit **0.3** ms.
  - `budget.test.ts`, second test: the judge's `lens_cpu_ms` verdict is PASS, with limit **0.2** ms.

## How it measures

1. `measure.mjs` runs in a child `node` started with `--import pin-load.mjs`. It calls the base's own task,
   `readingLens` from `benchmarks/reading-lens.mjs`, with `release`, `once` and `runs` matching `benchmarks/canvas.mjs`:
   - `release` runs `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, and the fingerprint names the
     release profile.
   - `once` runs `target/release/deep-gpu run`, or the release binary under `CARGO_TARGET_DIR`.
   - `runs` does one warm-up run and then five measured runs.

   Each run is one fresh `deep-gpu` process that draws two sides of the open book at 1920 × 1080 and 30 fps, 330 frames
   per side: 30 warm-up frames and 300 timed frames. One side has no pointer. The other has the viewer's pointer over
   the lesson block from frame 0. The run's readings are the differences between the two sides' median GPU and CPU
   frame times. `readingLens` takes each run's `idle` from `idleMark()` before the run and `idleSince(mark)` after it,
   and its load at the run's start and end.
2. `node benchmarks/canvas.mjs judge`, also started with `--import pin-load.mjs`, judges that report. It is the
   preflight's judge. It reads the task's targets (0.3 and 0.2) from `benchmarks/tasks/0202-canvas-reading-lens.json`
   and calls `judgeLimit` with `runs`, `fingerprint`, `loads` and `idle`.

**Each run lasts far over 100 ms.** One run is one process that draws 660 frames at 1920 × 1080 in the showpiece
class, which takes seconds. So `idleSince` always gives a reading.

**How the load is pinned.** `pin-load.mjs` replaces `os.loadavg` with a constant, max(4 × cores, 64) + 0.5, then calls
`module.syncBuiltinESMExports()`. Both children load it with `--import`, so every load the runs record and every load
the judge could read is above the core count. `os.cpus()` is untouched, so the idle readings are real. The test checks
that every run carries the planted load at its start and end. A judge that decides by the load therefore reads
INCONCLUSIVE, and one that decides by `idle` does not.

**Proving the lens is what is timed.** `once` counts each frame's `passes_ms`. Every timed frame on the pointer side
must include the `scene3d.lens` pass, and no frame on the plain side may include it. Without this check, a pointer that
misses the page would time two identical sides and pass for nothing.

**Verdicts.**
- FAIL fails the test.
- BLOCKED, INVALID, or a missing target also fail the test.
- PASS passes.
- INCONCLUSIVE fails the test on a fit reference Mac where every run left 1000 or more thousandths of a core idle,
  because there the judge must have read the load. To find out whether the machine is fit, `measure.mjs` asks
  `judgeLimit` itself. It passes five zero readings against a limit of 1, the real fingerprint, loads of 0 and the runs'
  real `idle`, and the machine is fit when that probe reads PASS. Any other INCONCLUSIVE skips the test with a message
  that starts with `INCONCLUSIVE`: off macOS (checked before anything is built), not a reference Mac, not fit, or a run
  with under one core idle.

## The scene (`page.ts`, this suite's own)

`benchmarks/reading-lens.mjs` imports `<root>/tests/acceptance/1184/page.ts` (`BLOCKS`, `bookDocument`,
`frameOfTexel`) and `<root>/tests/acceptance/465/fixtures/look.json`. That suite was taken out of this export. So
`measure.mjs` passes the task a `root` in a temporary folder that holds this suite's own `page.ts` at that path and a
copy of the 465 look. The task's own code does all of the timing and the look. `release`, `once` and `runs` point at the
real checkout.

`page.ts` sets up the scene the criterion and #1184's first criterion name:
- A book (a `mark.box@1`) lying on a desk. Its `page` anchor carries a face inset 0.30 × 0.21 m at 2000 px/m (600 × 420
  texels).
- In the inset, one `text@1` of 6 blocks: a heading, a lesson, key words, a formula, a question to predict and a
  prompt. Each is one line, at size 24, from texel (24, 24), with `reading: lens` and `lens {zoom: 2, radius: 72,
  card_size: 13}` (the values the task passes).
- The camera sits 1.2 m from the page centre and sees the page at 35° to the view, with a 40° field of view at 1920 ×
  1080. The document is in the `showpiece` budget class.
- A pencil rolls across the desk over the 12 s span, so every frame draws.

The pointer is `frameOfTexel(BLOCKS[1].centre)`, the lesson block. Its texel centre is 2.5 em into the line and 1.875 em
down from the text's top. That point lies inside the second row for any line height from 0.94 em to 1.87 em. The frame
point is projected the way `Camera::project` and `Text::frame_of` do it. The `scene3d.lens` check above confirms at run
time that the lens actually opened.

## Readings where the issue leaves a choice

- **What "add to the showpiece class" means.** It is read as the base task reads it: the difference between the median
  frame time with the lens and card open and the median with no pointer, on the same showpiece scene in the same
  process, for each run.
- **Where the scene's numbers come from.** The page's size, text size, desk, pencil and field of view are this suite's
  choices. The issue doesn't set them. The criterion's 35°, 1.2 m, 1920 × 1080 and 6 blocks come from #1184's first
  criterion.
- **The budget's margin.** It is `judgeLimit`'s own margin. The task file's 0.5 margin is for the perf lane's comparison
  with the merge base, which this suite doesn't run.

## Twin

`twins/decides-by-load/lines.json` changes `judgeLimit` in `scripts/benchmark.mjs`:
- It replaces the three lines that read `idle` with lines that mark a run loaded when its load at start or end is at or
  above `cpus().length`.
- It ignores `idle` entirely.

Under this twin, the pinned load makes the judge read INCONCLUSIVE. On a fit reference Mac, the probe (loads of 0) reads
PASS and every run had a core idle, so each test fails at `expect(verdict.status).toBe('PASS')`.

## Clauses not tested here

- **"In the local preflight."** The suite runs the preflight's own task code and judge, but not the preflight script
  itself.
- **The merge-base comparison of p50 and peak memory** in the task's `initialReason`. That belongs to the perf lane, not
  to this criterion.
- **Whether the card is drawn.** The suite proves that the lens pass runs on every timed frame. It reads no pixels to
  show that the card itself drew. The card's cost is in the timed frames either way, because the base stages it
  whenever the lens opens.
