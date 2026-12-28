# #149's budgets criterion, redrafted blind under #4609's timing rule

Criterion `#149.affd8de8`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: each
family's fixture plays within the showpiece budget at 1080p, paper adds under 0.2 ms of GPU a frame, and a collection
target costs no more than its declared bytes."

Written by a blind job from the issue's body, #4609's body (the rule a timing judge follows now), the criterion's text
and the base commit `af1cb047c`, with the issue's own test folders removed. No implementation branch, pull request or
earlier draft was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft (design: Dogfooding).

## What was read

- The issue's body, #4609's body and the criterion.
- `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`.
- `docs/canvas-primitives.md`: the budget class table (showpiece: 10 ms of frame GPU), Look `look@1`: light, paper,
  line profiles and drawn fills, Paint: noise fill, and Effect and GPU operator: collection targets ("about 4 MB for
  rgba16float at half 1080p").
- For surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
  `crates/deep-gpu-layer/src/{calls,film,view3d_args,marks2d_call}.rs`, `crates/deep-groups-render/src/groups.rs` (the
  `target_costs` rows), `crates/deep-canvas-drawn/src/spec.rs` (field shapes), `crates/deep-canvas-effects/src/module.rs`
  (how a pass reads a collection target), `crates/deep-canvas-marks/looks/notebook_pencil.json`, and other suites'
  conventions (`tests/acceptance/1832/README.md` for the line form, `2888`, `4291-redraft-4609`, `430`, `1871`, `3551`).

## How to run

`npx vitest run tests/acceptance/149-redraft-4688/` on a reference Mac (macOS, Metal). The file builds `deep-gpu`
(`cargo build --locked --bin deep-gpu`, debug) once, then drives `deep-gpu run` with one JSON scenario per process.
`lane.json` runs the folder alone; `budgets.test.ts` is its timed file.

## The tests, all tagged `#149.affd8de8`, in `budgets.test.ts`

Each takes one warm-up run and then five runs. A run is one `deep-gpu run` process holding every call of that test.
Each run's `idle` is `idleSince(idleMark())` around that process, and its load `{start, end}` is the one-minute load
read before and after it. Every `judgeLimit` call gets `limit`, `runs`, `fingerprint`, `loads` and `idle`.

1. **Each family's fixture within the showpiece budget at 1080p.** Ten families, each drawn in a 2D drawing look
   (`film2d`, a 1920 × 1080 figure with a 2D camera dollying) and in a 3D drawing look (`view3d` at 1920 × 1080 with
   `timings`, the camera orbiting). That makes 20 calls of 10 frames each per run. A run's reading for each of the 20 is
   the median `gpu_ms` of frames 2 to 9. Each of the 20 is judged against 10 ms.
2. **Paper adds under 0.2 ms of GPU a frame.** This test uses the paper family's fixture twice: under its look with the
   paper ground (tooth, age, world anchor, octave crossfade, with line and fill pressure) and under the same look on a
   flat ground. It does this in 2D and in 3D, with 64 frames a call. A run's reading is the median `gpu_ms` of frames 8
   to 63 on paper less the same on the flat ground. A saving reads as 0, because `judgeLimit` takes no negative run.
   The order alternates by run. The warm-up also checks that the paper is drawn: each first frame's `pixel_hash` on
   paper must differ from the one on the flat ground. Each dimension is judged against 0.2 ms.
3. **A collection target costs no more than its declared bytes.** The targets family's 2D fixture has a group whose
   pass (`gpu.pass@1`) reads the collection `crayon`'s four targets: color at full resolution, coverage at half,
   pressure at half with mips, and height at full with mips. Each run makes two `layers` calls with `by: ["gpu_layer"]`,
   `float: true` and `target_costs: true`, on the fixture without its camera: a camera item makes its writer layer a 3D
   one, which `layers` draws through the scene and lists no target for. Each call's GPU side must be drawn, not refused. Each row must declare its size, `rgba16float`, and
   `declared_bytes` = 8 bytes a texel over its level 0, or over its full mip chain (`floor(log2(max(w, h))) + 1` levels).
   Each row must also report `bytes` above 0. A run's reading is the most `bytes` either call reports. Each target is
   judged with its declared bytes as the limit.

### Expected values

- Showpiece frame GPU: 10 ms at 1920 × 1080 (`docs/canvas-primitives.md`, budget classes).
- The paper's added frame GPU: under 0.2 ms at 1920 × 1080 (the criterion).
- Declared bytes at 1920 × 1080: color full 16,588,800 B, coverage half (960 × 540) 4,147,200 B, pressure half with
  mips (10 levels) 5,528,440 B, height full with mips (11 levels) 22,117,240 B. Each is computed by `declaredBytes` in
  `fixtures.ts` from the size, resolution and mips.

## The verdicts and the load

- `helpers.ts`'s `benchmark()` replaces `os.loadavg` (the module object, through `createRequire`) with one that
  answers `4 × cores + 8` and calls `syncBuiltinESMExports()`, and only then imports `scripts/benchmark.mjs`. The load
  is planted above this machine's core count in the process whose `judgeLimit` decides. `os.cpus()` stays real, so
  `idle` is the kernel's reading.
- FAIL or BLOCKED fails the test. PASS passes it.
- On a fit reference Mac where every run's `idle` is 1000 or more, an INCONCLUSIVE on five runs the judge's rule decides
  (all within the limit, or all over it by more than the margin, the larger of 5% and the runs' spread) fails the test
  at its own `expect`: the judge read the load. INCONCLUSIVE for any other reason is a skip whose message starts
  `INCONCLUSIVE`: off a reference Mac, an unfit machine, a run with `idle` under 1000 or unread, or five runs that are
  neither all within the limit nor all over it by more than the margin, which the judge itself leaves undecided. "Fit" is the judge's own fingerprint checks, read
  from the exported `references` and `fingerprint()`. On an unfit machine the five runs aren't taken.
- Every run lasts well over 100 ms: one process starts a GPU device and a window and plays 20 calls of 10 frames, or 4
  calls of 64 frames, or makes two 1080p `layers` calls that each write a 33 MB float picture.

## The wrong program

`twins/decides-by-load/lines.json` (`twins.json`: `#149.affd8de8` → `decides-by-load`) changes three lines of
`judgeLimit` in `scripts/benchmark.mjs`. The changed judge decides "loaded" by `loads`: INCONCLUSIVE when a run's load
at its start or end is at or above `cpus().length`. It ignores `idle`. Under it, every judged budget reads INCONCLUSIVE
against the planted load, so on a fit, quiet reference Mac a test whose five runs are all within their limit (the families' frame GPU, the
targets' bytes) fails at its `expect` on the verdict. The `find`
matches once at the base, and the edited file passes `node --check`.

## Readings where the issue leaves a choice

- **Families.** The issue doesn't list them. They are read here as the issue's Scope and Fields groups: light (two
  rims, cast, weight), paper, line profiles, ink, wash, spatter, offset, hatch, collection targets (in 2D a pass reading
  a collection's targets, in 3D strokes laid on a collection's surfaces), and noise fill. Each has an original subject,
  written here. Fixtures are written by this job, not taken from the implementation.
- **The showpiece budget** is judged on frame GPU (10 ms). Frame CPU (4 ms) is not judged: the acceptance build is the
  debug `deep-gpu` other GPU suites use, and its CPU times aren't the shipped build's. GPU memory (512 MB a window) is
  not read: no reply reports it.
- **"Compared with the merge base"** is not taken. The limits are absolute (10 ms, 0.2 ms, the declared bytes). Building
  the merge base's `deep-gpu` in a second checkout would take this folder past its time budget. The paper's cost is a
  paired comparison in one build instead: paper against a flat ground.
- **"In the local preflight"**: the folder runs as a timed lane alone. It doesn't check that `benchmarks/budgets.json`
  holds these budgets, since the issue names no task IDs.
- **An INCONCLUSIVE that straddles the limit** on a fit, quiet Mac is the judge's own word (`judgeLimit`: neither all
  within nor all over by more than the margin), so the test skips as `INCONCLUSIVE`, never a pass.

## Wall time

On a reference Mac with a warm `target/`: the build takes a few minutes or less. Test 1 makes 6 runs of 20 calls (about
30 to 60 s a run). Test 2 makes 6 runs of 4 calls of 64 frames (about 20 to 40 s a run). Test 3 makes 6 runs of 2
`layers` calls (a few seconds a run). The total is about 6 to 10 minutes. A cold debug build of `deep-gpu` can add more.
Each test is bounded at 18 minutes and the build at 15.
