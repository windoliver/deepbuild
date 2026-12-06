# #4372, blind redraft loads-b

A fresh draft of #4372's timing test under the design's Dogfooding rule. Every `judgeLimit` call gives `loads`, the one-minute load at each run's start and end, and `idle`, each run's `idleSince` reading in thousandths of a core, as `scripts/loads-lint.mjs` requires.

## What was read

- Issue #4372, body and comments.
- `docs/canvas-primitives.md`: The path grammar, The cost model (`heavy.scene`).
- `docs/adr/0076-documents-cross-the-boundary-as-an-arena-and-a-patch-sums-its-costs-by-item.md` ("A merge answer's `timing`").
- `crates/deep-canvas/src/main.rs` and `crates/deep-canvas/src/document/arena/merge.rs`: the `deep-canvas merge` line, its `include: ["timing"]` and `timing.merge_ms` / `timing.check_ms`.
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`) and `scripts/loads-lint.mjs`.

`node scripts/design-section.mjs --issue 4372` refused (`#4372 is not among the 1075 open issues read`), so the sections the issue links were read directly.

## The criteria, verbatim

- **AC2** `#4372.b49eb497`: On the 10,000-item `heavy.scene` authoring/undo benchmark (200 value patches + 200 undos), p95 patch apply drops under 0.5 ms (4x below the 2 ms budget), 10k-item merge drops under 25 ms (8x below the 200 ms budget), live heap growth is <= 4 MiB, and per-frame evaluation performs **0 heap allocations** after warm-up (verified by counting allocator)
  - Owner, Dec 4: the budget reads `timing.merge_ms` of a `deep-canvas merge` answer whose line has `"include": ["timing"]`.
- **AC3** `#4372.7fb08c63`: `#3903` (`canvas-game-state` fed instancer) and `#4305` (800-body 1,200-step bake) peak under 200 MB RSS (down from 3.2 GB / 4.2 GB) via binary columnar transfer with zero JSON marshaling between logic/physics and `view3d`

## What it tests

- `ac2-merge.test.mjs`, `AC2 #4372.b49eb497: a 10,000-item merge reads timing.merge_ms under 25 ms on the reference Mac`: builds the release `deep-canvas`, then five runs, each a fresh process answering a warm-up merge line and then the measured one, of 10,000 items in two writer layers where each side renames 200 items in its own layer. Each answer must be `merged` with `timing.merge_ms` and `timing.check_ms`. `judgeLimit` judges the five `merge_ms` readings against 25 ms with `loads` and `idle`. Off the reference Mac, or loaded, it skips as INCONCLUSIVE with the judge's reason; it never passes there.

- `ac2-patches.test.mjs` builds the release `deep-show` and runs `deep-show run` scenarios on the same 10,000 items, where the session's writer owns layer one. The steps are 200 value patches (`set` on an item's `name`, `include: ["timing"]`), then 200 undos of them, newest first.
  - `AC2 #4372.b49eb497: p95 patch apply over 200 value patches and 200 undos of 10,000 items is under 0.5 ms on the reference Mac`: every step must be `applied` with `timing.apply_ms` (ADR 0076). Each run's p95 over the 400 steps goes to `judgeLimit` against 0.5 ms with `loads` and `idle`.
  - `AC2 #4372.b49eb497: 200 value patches and 200 undos of 10,000 items grow the peak resident by at most 4 MiB on the reference Mac`: each run is two processes, one that loads the document and draws a frame, and one that does the same and then the 400 steps. Growth is the second's peak resident (`/usr/bin/time`, `parsePeakRss`) less the first's, judged against 4 MiB with `loads` (the first's start, the second's end) and `idle` (the lower of the two readings).
  - `AC2 #4372.b49eb497: after warm-up a frame of the 10,000-item document makes 0 heap allocations by the counting allocator`: the `frames` call's per-frame `allocs` (deep-show's counting allocator) must be 0 for frames 11 to 60. It is a count, so it is held on any machine.

- `ac3-peaks.test.mjs` (`peaks.mjs`) builds release `deep-gpu`, `deep-play`'s `play_bake` example and #544's assembler (`tests/acceptance/544/wat`, allowed by the coordinator for surfaces only). Each test takes a warm-up run and then five runs, judged by `judgeLimit` against 200 MB with `loads` and `idle`.
  - `AC3 #4372.7fb08c63: #3903 view3d drawing a fed 100,000-slot instancer peaks under 200 MB above deep-gpu's floor on the reference Mac`: the swarm scene from `benchmarks/game-state.mjs` has a logic item writing 100,000 `live`/`gen`/`pos` rows and an `instance@1` fed from them, drawn by `view3d` for 30 frames. The look is `crates/deep-gpu-layer/fixtures/parity/relation/sphere-turn.json`'s base look. A run is the swarm's peak resident less the floor's, per the owner's Dec 4 note: the same view3d call on the same document with no items and no camera.
  - `AC3 #4372.7fb08c63: #4305 800-body 1,200-step drop bake peaks under 200 MB resident on the reference Mac`: `benchmarks/drop.mjs`'s `dropScene()` (400 boxes and 400 balls, 120 Hz) with a 10 s span, so 1,200 steps, baked by `play_bake play`, the surface `benchmarks/physics.mjs` uses. The reading is its peak resident.

Where the issue and the design differ, this draft writes the issue's values. AC3 writes the issue's 200 MB; for #3903 it reads the peak above deep-gpu's floor as the owner's Dec 4 comment says, and for #4305 the plain peak resident as the issue says. The issue says live heap growth is at most 4 MiB; the design's heavy.scene says 16 MiB over the patches and 16 MiB more over the undos. No surface reports live heap bytes, so growth here is read as the growth of the peak resident. The document holds 10,000 `group@1` items, not the design's meshes and images, because the design names no CLI fixture of heavy.scene. The p95 is taken over patches and undos alike, since an undo is a patch call.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/4372-redraft-loads-b/ac2-merge.test.mjs tests/acceptance/4372-redraft-loads-b/ac2-patches.test.mjs tests/acceptance/4372-redraft-loads-b/ac3-peaks.test.mjs
```

It builds `deep-canvas` and `deep-show` with `cargo build --locked --release` into `CARGO_TARGET_DIR`, else `target/`.

## Twins

- `merge-spins` (`#4372.b49eb497`): `merged_line` spins 60 ms after it reads its start time, so every `merge_ms` is over 25 ms by more than the margin. It must fail `ac2-merge.test.mjs` with the judge's FAIL on the reference Mac.
- `apply-spins` (`#4372.b49eb497`): deep-show's `patch_shared` spins 2 ms after its start, so every `apply_ms` is over 0.5 ms. It must fail the p95 patch apply test with FAIL on the reference Mac.
- `patch-leaks` (`#4372.b49eb497`): `patch_shared` leaks 64 KiB of written bytes per step, about 25 MiB over 400 steps. It must fail the peak-resident growth test with FAIL on the reference Mac.
- `frame-allocates` (`#4372.b49eb497`): the counted frame allocates one 64-byte vector. It must fail the 0-allocation test on any machine.
- `fed-holds-300mb` (`#4372.7fb08c63`): `fed::bake` in deep-gpu-layer leaks 300 MiB of written bytes, which only the fed document reaches and the floor does not. It must fail the #3903 test with FAIL on the reference Mac.
- `bake-holds-300mb` (`#4372.7fb08c63`): `deep_play::worlds::inline` leaks 300 MiB of written bytes. It must fail the #4305 test with FAIL on the reference Mac.
