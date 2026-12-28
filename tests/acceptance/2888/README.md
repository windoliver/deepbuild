# Acceptance tests for #2888: shadow maps hold 16 bits a texel

Written blind at the base `9ed09eace` (origin/main) from issue #2888, the design sections it links and that base. The
job saw no fix, no branch, no pull request and no other session's work. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Sources

- **The issue**, #2888: its account (`FORMAT` in `shadow.rs`, the local maps' format in `local.rs`, the design's
  "3 MB per point light at 512 px with 16-bit depth", the cascades' 67.1 MB read by #2189 as 67.6 MB), Scope, six
  criteria, Runs on and Proof.
- **The design**: `docs/canvas-primitives.md` (Light policy: cascades; Light policy: local shadows; The cost model;
  Meter and degrade ladder), `docs/technical-design.md` (Numbers version 0 has to hold: every task carries its own
  budgets, five runs after warm-up under the GPU lease, the margin, the reference Macs). **AGENTS.md.**
- **Its dependency and the suites it names**: #2033 and `tests/acceptance/2033/` (sweep, `twins.json`, `twins/`);
  #2189 and `tests/acceptance/2189/` with `2189-redraft-ac1/` and `2189-redraft-ac3/` (the `envelope` call, its
  `gpu_memory.estimate_bytes` beside `peak_bytes`, the every-pass scene in `fixtures/every-pass.json`);
  `tests/acceptance/1903/` (the look and the writer); `crates/deep-scene3d-render/tests/held_memory.rs` (what a
  renderer holds: the device's allocated size, drained, before a renderer and after its frame).
- **The base, for surfaces only**: `crates/deep-scene3d-render/src/shadow.rs` (`SIZE`, `FORMAT`, `local_map`),
  `local.rs` (`bytes`, `Locals::ensure`), `held.rs` (`of`), `scene3d.wgsl` (`shadow_fs`, `cascade_lit`, `local_lit`),
  `crates/deep-gpu/src/memory.rs`; for the timing, `tests/acceptance/2704/` (`mainBin`, the GPU lease) and
  `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`); for twins, `scripts/proof-runs.mjs` (`twinsOf`,
  `twinOverlay`: `lines.json`).

## Criteria to tests

Each test's title starts `AC<n> #2888.<id>`, the ID the first 8 hex digits of SHA-256 of the criterion's text, trimmed
and whitespace collapsed (`scripts/proof-change.mjs`, `criterionId`; it gives #2033's four IDs as its README does).

| ID | Criterion (short) | Test | Twin |
|---|---|---|---|
| AC1 `#2888.cc2d04d5` | the every-pass scene's four cascades at most 34 MB on the device | `ac1-cascades.test.ts` | none: fails on the merge base |
| AC2 `#2888.6f1bc79f` | a point light's cube at most 3.2 MB, a spot's map at most 0.6 MB | `ac2-local-maps.test.ts` | none: fails on the merge base |
| AC3 `#2888.1b59ec47` | #2033's sweep passes unedited; an 8-bit map and a local bias under a step fail it | `ac3-sweep.test.ts` | `eight-bit-map`, `local-bias-under-a-step` |
| AC4 `#2888.1d04919e` | the estimate within 10% of the device's peak; a 4-byte estimate fails naming the map | `ac4-estimate.test.ts` (2 tests) | `estimate-four-bytes` |
| AC5 `#2888.b3b6fe89` | the castle at 1080p: frame GPU time p50 over five alternated rounds no higher than the merge base's | `ac5-castle-timing.test.ts` | `slow-sun-lookup` |
| AC6 `#2888.4da6ac7b` | no acceptance test edited; goldens that moved listed with their approved proposals | `ac6-unedited.test.ts` (2 tests) | its own second test |

Twins are described in `twins/README.md`.

## The surfaces

- **The probe** (`probe/main.rs`, AC1, AC2 and AC4's second test): a crate of its own laid out under
  `target/acceptance-2888-probe/crate` (never in this folder), depending on this checkout's `deep-canvas-scene3d`,
  `deep-gpu` and `deep-scene3d-render`, built with `cargo build --offline` (as #2033, #2189 and #2704 build theirs, with no lease of their own: the folder runs alone under its lane) into
  `target/acceptance-2888-probe/target`. For each document it is given, it makes the scene with `Frames`, drains the
  device and reads `deep_gpu::memory::allocated`, makes a `Renderer`, draws one frame with `draw_offscreen`, drains
  and reads again with the renderer alive: what the renderer holds, as `held_memory.rs`'s `held` reads it. Beside it,
  `deep_scene3d_render::held::of` (the check's estimate), whether the scene and its mirror's view are cascaded, the
  local maps the renderer drew and any error the device raised.
- **`deep-gpu run`'s `envelope` call** (AC4's first test), as #2189 drives it: one scene, `render: {seconds: 1,
  pixels: [1280, 800]}`, no first frame wait; the scene row's `gpu_memory.estimate_bytes` and `peak_bytes`.
- **#2033's suite**, run unedited in a child Vitest (AC3), its JSON report read back.
- **`deep-gpu run`'s `view3d` call** with `timings: true` (AC5): each frame's `gpu_ms`.
- **git** (AC6).

## How each criterion is read

**AC1.** Two documents through the probe at 1280 × 800: #1903's every-pass scene as #2189's fixture holds it, and the
same with the sun's `shadow: false`. The difference is what the sun's cascades hold. The every-pass scene has a mirror
floor whose own renderer draws the sun's cascades too (#2189's table), so the difference is divided by the renderers
that draw them (1, plus 1 when the mirror's view is cascaded, as the probe reports from
`deep_canvas_scene3d::mirror::view(..).cascaded()`). Each set of four must be at most 34,000,000 B. At the
base a set reads 68.22 MB against the 67.11 MB of four 2048² 4-byte layers (#2189 traced the texture at 67.6 MB), so
about 1.1 MB a set is the device's padding or what else a shadowed sun brings; AC2's spot shows the latter is small.
A 16-bit set with the same 1.66% over its texels would read 34.1 MB and fail (Ambiguities, below). Guards: both
frames drawn with no device error; the first scene cascaded and the second not; the difference above 0.

**AC2.** Four documents through the probe at 256 × 160: a floor and a box under one shadowed point light (at
(0.8, 2.6, −1), power 40) or one shadowed spot (above the box, aimed down, outer 45°, inner 40°), each beside the
same document with the light's `shadow: false`. The document's `light_policy` names `shadowed: {points: 1}` or
`{spots: 1}` and no `local_map`, so the maps are fixed maps at the default 512 px (Light policy: local shadows,
`local: auto`). The difference is what the device holds for the light's map: the cube at most 3,200,000 B, the spot's
at most 600,000 B. Guards: one local map drawn with the shadow, none without. At the base the spot reads 1.06 MB
(its 512² × 4 B is 1.05 MB), so what a shadowed light brings beside its map is about 0.01 MB; the cube reads 7.98 MB
against its 6.29 MB of texels, and a cube at 256 px reads 1.58 MB against 1.57 MB, so the device allocates the
six-layer 512 px map with about 1.7 MB of padding. That padding is what the device holds for the cube, and is counted.

**AC3.** `tests/acceptance/2033/` as the checkout holds it, run by Vitest in a child with `--no-file-parallelism`
and a JSON report. Every one of its four tests (`#2033.572c2d31`, `#2033.6912f5fe`, `#2033.51cea4a6`,
`#2033.4b94b05f`) must be there and pass. A failure lists each failed test with its own message and adds the first
elevation #2033's sun-lit test names and every "the spot/point light at N m" its local tests name. A test of #2033's
that throws BLOCKED makes this one BLOCKED; one that skips makes this one INCONCLUSIVE.

**AC4.** First test: the two shadowed documents of AC2, each played by its own `envelope` call (its own process) at
1280 × 800: `|estimate_bytes − peak_bytes| ≤ 10% of peak_bytes`, as #2189 holds it. Second test: through the probe,
the estimate's count for the map (`held::of(..).fixed` with the shadow less without) beside what the device holds for
it (AC2's reading): within 10% of the device's, a failure naming the map ("the point light's cube", "the spot's map").
At the base this fails on the cube: the estimate counts its 6.29 MB of texels, 21% under the 7.98 MB the device holds.

**AC5.** This checkout's `deep-gpu` (built as #2033's suite builds it) and the merge base's (`git merge-base HEAD
origin/main`, built by `tests/acceptance/2704/`'s `mainBin` into `target/acceptance-2704-main/<commit>`) each draw
`packs/examples/castle.json` with its look and `packs/composites-1.0.0` at 1920 × 1080, 40 frames at 30 fps, under the
machine's GPU lease. One round of both is thrown away, then five rounds, the side that goes first swapping each
round. A run's reading is the median `gpu_ms` of its last 30 frames. The limit is the median of the merge base's five
readings; `judgeLimit` judges the change's five against it with each run's idle cores: PASS when all five are within
it, FAIL when all five are over it by more than the margin (5% or the five's spread), otherwise INCONCLUSIVE.

**AC6.** `git diff --no-renames --name-status <merge base> -- tests/acceptance` over the working tree: every line but
an addition is an edited or removed acceptance test, and there must be none. The second test makes a git repository
in a temporary folder, commits two tests, edits one, removes the other and adds a third, and requires the reader to
name exactly the first two.

**Runs on.** Every GPU test first reads the machine: off a reference Mac (`crates/deep-show/reference-macs.json` plus
the Mac18,1, through #2033's helpers) it skips with `INCONCLUSIVE: …` (a skip, never a pass), and nothing is built; a
probe or a `deep-gpu` that finds no GPU throws `BLOCKED: …` (an error, never a pass), as does a device that reports no
allocated size. AC6 runs anywhere.

## Where the issue is silent, and what was chosen

- **"Read from the device as held_memory.rs reads it"** (AC1) is read as a renderer's held bytes with and without the
  sun's shadow, through a probe, since no binary reports a renderer's held bytes; the mirror's renderer's cascades
  are divided out (above), since the criterion names "its four cascades".
- **The view's size.** AC1 draws at 1280 × 800 and AC2 at 256 × 160: a map's side doesn't follow the view's, and the
  difference cancels every target that does.
- **"MB"** is 10⁶ bytes: the issue's merge-base figures, 6.3 MB and 1.05 MB, are 512² × 6 × 4 and 512² × 4 bytes in
  10⁶.
- **AC2's and AC4's scenes** are the issue's "a scene with one shadowed point light" and "one with a shadowed spot":
  a floor and a box, `held_memory.rs`'s, under the one light, no sun; the documents are `localDoc` in `helpers.ts`.
- **"The device's peak, as #2189 holds it"** is the envelope's `peak_bytes` at #2189's 1280 × 800. A map is 3 MB of
  a peak near 100 MB there, so a 4-byte estimate passes the whole; the planted estimate is caught by the map's own
  count beside the device's (AC4's second test), which names the map.
- **AC3's "with no edit"** is the suite run as the checkout holds it; that it is unedited is AC6's.
- **AC5's "no higher than the merge base's"** is the design's timing rule: the merge base's p50 is the limit, five
  runs of the change are judged against it with the margin, and a result neither all within nor all over is
  INCONCLUSIVE (a skip). "The frame's GPU time" is `view3d`'s per-frame `gpu_ms`. The timing grant is the GPU lease
  file #2516 and #2704 hold; the run reads idle cores per change run, as `judgeLimit` asks.
- **AC6's second sentence**, each moved golden listed in the PR with its approved proposal, is not a test's: a PR body
  is not in the checkout, and the guard lane (`node scripts/proof.mjs guard`) is what refuses an unapproved golden.
  Only the first sentence is tested.

## Run them

```sh
npm ci --no-audit --no-fund && npm run build --workspaces     # once: vitest.config.ts needs the built packages
PATH=$HOME/.cargo/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run tests/acceptance/2888/ --testTimeout=1200000 --no-file-parallelism --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/2888/tsconfig.json
```

The files write only into temporary folders they delete, into `target/acceptance-2888-probe/` (the probe's crate and
build) and `target/acceptance-2704-main/` (the merge base's tree and build). `lane.json` keeps the folder alone and
lists AC5's file as timed and AC3's as slow. `BASE-FAILURE.txt` says what each file got at the base.

## Ambiguities left for the owner

- **AC1's 34 MB against the device's padding.** The issue's 34 MB is four 2048² 2-byte layers (33.55 MB) rounded up.
  The device holds more than a format's texels: at the base the cascades read 68.22 MB a set for 67.11 MB of texels
  (+1.66%), and the point light's cube 7.98 MB for 6.29 MB (+27%). If a 16-bit set is padded by the same share it
  reads about 34.1 MB and fails AC1, and if the cube is padded as at the base it reads about 4.0 MB and fails AC2.
  The criteria say "read from the device", so the tests read what the device holds and keep the issue's bounds.
- **AC4's base failure on the cube.** The estimate counts a map's texels; the device holds the cube with padding, so
  the map's own comparison fails at the base (6.29 MB counted, 7.98 MB held). The issue expected AC4 to pass at the
  base and fail only on the planted estimate.
- **The local bias's account.** The issue speaks of the local lights' bias as `1e-5`; the base already biases a
  local tap by half a texel of its map. The twin `local-bias-under-a-step` sets the bias to half a 16-bit step,
  which is under a 32-bit map's step, so #2033's sweep passes it at the base; it bites only over the change's 16-bit
  maps, where the step is coarser.
- **The probe's build is not under the lease.** The probe builds with plain `cargo build --offline`, as the #2033,
  #2189 and #2704 suites build theirs; under `scripts/lease` it waited past 25 minutes in the throttle queue at a load
  near 200.
