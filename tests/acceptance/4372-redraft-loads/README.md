# Blind redraft for #4372: AC2 and AC3, judged with loads and idle cores

A fresh draft under the design's Dogfooding rule. It exists because a timing test for this criterion called
`judgeLimit` without `loads`, which `scripts/loads-lint.mjs` refuses. Every `judgeLimit` call here gives `loads` (the
one-minute load at each run's start and end) and `idle` (one `idleSince` reading a run, from `idleMark` at its start).

## What was read

- Issue #4372, its body and comments, including the owner's Dec 4 notes under AC2 (`timing.merge_ms` is the merge
  budget's reading) and AC3 (#3903's 200 MB is measured above deep-gpu's floor).
- The design: `docs/canvas-primitives.md` "The path grammar" and "The cost model" (heavy.scene: two writer layers,
  8 meshes of 100,000 triangles placed once, a 12-triangle box placed 9,992 times, 4,996 in each layer, 4 images of
  2,048 × 2,048 px rgba8 with all 12 mips, 4 lights), `docs/technical-design.md` "Numbers version 0 has to hold", and
  `docs/adr/0076-documents-cross-the-boundary-as-an-arena-and-a-patch-sums-its-costs-by-item.md`.
  `node scripts/design-section.mjs --issue 4372` refused because the issue is closed.
- Code at the base: `crates/deep-canvas/src/main.rs` (`merge` with `include: ["timing"]`),
  `crates/deep-canvas/src/document/arena/merge.rs`, `crates/deep-canvas/src/schedule/mod.rs` (`frame`),
  `crates/deep-show/src/main.rs` (calls), `crates/deep-show/src/shared/calls.rs` (`timing.apply_ms`),
  `crates/deep-show/src/counting.rs` and `frames.rs` (each frame's `allocs`), `crates/deep-gpu/src/footprint.rs`
  (the `footprint` call's heap), `crates/deep-gpu-layer/src/counting.rs`, `crates/deep-canvas-scene3d/src/slots.rs`,
  `crates/deep-play/src/worlds.rs` and `examples/play_bake.rs`, `benchmarks/game-state.mjs`, `benchmarks/drop.mjs`,
  `benchmarks/physics.mjs`, `benchmarks/canvas.mjs`, the task files `0146-canvas-game-state.json` and
  `0220-physics-play-bake.json`, and, for conventions, `tests/acceptance/1832/README.md`, `3016/fixture.rs`,
  `96-redraft-1412/helpers.ts` and `4375/`.
- The judge and readings: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
  `scripts/loads-lint.mjs`.
- The titles of #3903 and #4305 and #4305's body, to find the surfaces the criterion names.

## The criteria, verbatim

- **AC2** `#4372.b49eb497`: On the 10,000-item `heavy.scene` authoring/undo benchmark (200 value patches + 200 undos), p95 patch apply drops under 0.5 ms (4x below the 2 ms budget), 10k-item merge drops under 25 ms (8x below the 200 ms budget), live heap growth is <= 4 MiB, and per-frame evaluation performs **0 heap allocations** after warm-up (verified by counting allocator)
- **AC3** `#4372.7fb08c63`: `#3903` (`canvas-game-state` fed instancer) and `#4305` (800-body 1,200-step bake) peak under 200 MB RSS (down from 3.2 GB / 4.2 GB) via binary columnar transfer with zero JSON marshaling between logic/physics and `view3d`

## The tests

`heavy.test.mjs`
- `AC2 #4372.b49eb497: on heavy.scene, p95 patch apply is under 0.5 ms, the 10k-item merge_ms under 25 ms and live heap growth over 200 patches and 200 undos at most 4 MiB, judged on the reference Mac`:
  five fresh release `deep-show run` processes after a warm-up one, each presenting heavy.scene, running 30 frames,
  reading `footprint`, applying 200 value patches (`set items/<box>/at/pos` on the agent layer's boxes) and their 200
  undos with `include: ["timing"]`, then reading `footprint` again. A run's patch reading is the p95 of its 400
  `timing.apply_ms`; its heap growth is the heap (the footprint's unnamed heap plus the gauges it places on the heap)
  after less before, in MiB. Five fresh release `deep-canvas merge` processes after a warm-up one each merge
  heavy.scene with two sides that each move 100 boxes of their own layer, reading `timing.merge_ms`. Each of the three
  is judged by `judgeLimit`; any FAIL fails the test, all PASS passes it, anything else skips as INCONCLUSIVE.
- `AC2 #4372.b49eb497: after warm-up each frame of heavy.scene makes 0 heap allocations, as the counting allocator reads it`:
  one release `deep-show run` presents heavy.scene and runs 90 frames one frame apart; frames 31 to 90 each read
  `allocs` 0. A count, so it holds on any machine.

`peaks.test.mjs`
- `AC3 #4372.7fb08c63: #3903, canvas-game-state's fed 100,000-slot instancer drawn by view3d, peaks under 200 MB of resident memory above deep-gpu's floor, judged on the reference Mac`:
  release `deep-gpu run` with one `view3d` call of 30 frames at 640 × 400 on the canvas-game-state swarm (the crowd
  program writes 100,000 slots' live, gen and pos; assembled by #544's assembler), and the same call on a document that
  holds only its camera. A run's reading is the swarm's peak resident (`/usr/bin/time -l`) less the floor's, in MiB.
- `AC3 #4372.7fb08c63: #4305, the 800-body drop baked for 1,200 steps as play bakes it, peaks under 200 MB of resident memory, judged on the reference Mac`:
  release `play_bake play` on `benchmarks/drop.mjs`'s drop with a 10 s span (1,200 steps at 120 Hz), its peak resident
  memory in MiB.

Off macOS the two AC3 tests and the heap reading skip as INCONCLUSIVE, naming why; off a reference Mac every judged
reading is INCONCLUSIVE, never PASS.

## Run them

```sh
node --test --test-concurrency=1 tests/acceptance/4372-redraft-loads/heavy.test.mjs tests/acceptance/4372-redraft-loads/peaks.test.mjs
```

Each file builds what it runs with `cargo build --locked --release` (deep-show, deep-canvas, deep-gpu from
deep-gpu-layer, play_bake from deep-play, and #544's assembler into its own target folder). `lane.json` keeps the suite
alone.

## Twins

Each is kept as its wrong lines (`twins/<name>/lines.json`), listed in `twins.json` under its criterion.

| Twin | What it plants | Test it must fail |
|---|---|---|
| `patch-apply-spins` | `deep-show`'s patch spins 2 ms before its `apply_ms` is read | AC2 judged test (patch p95 FAIL) |
| `merge-spins` | the arena merge spins 60 ms after reading its line | AC2 judged test (merge_ms FAIL) |
| `patch-leaks-heap` | each patch and undo leaks 64 KiB, 25 MiB over the run | AC2 judged test (heap growth FAIL) |
| `frame-allocates` | the scheduler's `frame` allocates a 64-byte vector each frame | AC2 zero-allocation test |
| `instancer-holds-ballast` | a fed instancer leaks 128 bytes a slot each frame, about 12 MiB a frame | AC3 #3903 test |
| `bake-holds-ballast` | play's world bake holds 400 MiB while it runs | AC3 #4305 test |
