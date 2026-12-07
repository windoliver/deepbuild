# Acceptance tests for #4368, criterion 3, blind redraft: the base's vello_gpu p50 retaken on the frame's own measure

A blind redraft of `tests/acceptance/4368/budget.test.ts`, approved by the owner. The job saw only issue #4368, its
epic #4366, `node scripts/design-section.mjs --issue 4368`, base commit `d26dfa8e4`, and the folders
`tests/acceptance/4368/` and `tests/acceptance/385-redraft-4368/`. It never saw an implementation. The implementing agent
doesn't edit these files (AGENTS.md, Proof).

## Why the redraft

Criterion 3 asks for a frame p50 "beating the merge base's vello_gpu p50 by at least 2×". `4368/budget.test.ts` judges
the new renderer's frame p50 as `gpu_ms + cpu_ms` from `frames2d`:

- GPU time is the frame's passes.
- CPU time is the host's time to encode and submit the frame.

It compares that against the base's `spike2d` `handoff_ms` p50. At the base, `handoff_ms` is `render_ms + ui_ms + gpu_ms`
(`crates/deep-gpu-layer/src/marks2d.rs`, `spike2d`):

- `render_ms` is the render side's time from the end of rendering to ready (`Times::handoff`).
- `ui_ms` is GPUI's latch and paint.
- `gpu_ms` is GPUI's window command buffer past its baseline.

None of the three holds Vello GPU's encode on the CPU or Vello GPU's passes on the GPU. So the old constant (median
0.0499 ms) leaves out the very work the new renderer is timed on, and the two numbers can't be compared. This redraft
keeps the rest of criterion 3 as `4368/budget.test.ts` has it. It replaces the constant with the base's Vello GPU frame
measured on the measure the new renderer is judged by.

## The base's measure

`film2d` (`crates/deep-gpu-layer/src/film.rs`, #417) draws a document's 2D writer layer by Vello GPU on the GPU layer's
device, each frame redrawn, shown through the handoff. It answers each frame `{gpu_ms, cpu_ms}`:

- `gpu_ms`: the GPU layer's part, from the end of Vello GPU's encode to the device's report that its passes are done,
  plus what GPUI's window spent on the GPU past its baseline. The film's doc calls this an upper bound: it also holds
  the submit and the wait for the report.
- `cpu_ms`: building the frame's marks, Vello GPU's encode on the render side, and GPUI's latch and paint.

That's the frame's passes on the GPU plus the frame's encode on the CPU, the measure `frames2d` reports. The base's
frame p50 here is p50 of `gpu_ms + cpu_ms` per run. Its GPU part is an upper bound, so the base reading is if
anything too slow. That makes "at most half of it" easier for the new renderer, not harder.

## What the base does (measured on this Mac)

Mac17,10 (M5 Max, 18 cores, a reference Mac), on 2026-12-05, at the base `d26dfa8e4`. `deep-gpu` was the dev
(unoptimized) build with `test-meter`, the same profile `useBuilds` builds for the test. `film2d` drew
`tenThousandMarksDoc()` at 1600 × 1000 (10,001 fills a frame), one warm-up run and then five runs of 300 frames, all in
one `deep-gpu run`:

| Run | p50 `gpu_ms + cpu_ms` | `gpu_ms` p50 | `cpu_ms` p50 | `gpu_ms` p95 | `cpu_ms` p95 |
|---|---|---|---|---|---|
| 1 | 25.0352 | 2.5823 | 18.9832 | 20.3245 | 46.5745 |
| 2 | 22.8171 | 2.4337 | 18.2978 | 16.1578 | 31.7141 |
| 3 | 31.9382 | 2.6412 | 22.0558 | 23.0883 | 68.1613 |
| 4 | 32.6632 | 2.0330 | 25.5265 | 25.0217 | 68.8171 |
| 5 | 34.4765 | 1.8362 | 26.3267 | 26.8549 | 72.4986 |

The load average was 66.6 / 65.0 / 64.3 before and 61.8 / 63.5 / 63.7 after, on 18 cores: the machine was heavily
loaded by other sessions' builds. The test holds the five frame p50s as `BASE_VELLO_GPU_FRAME_P50_MS`. Their median is
31.9382 ms, so the bar is 15.97 ms. That bar is far looser than the 0.5 ms p95 caps, which are the binding part of the
criterion. A quiet machine would read the base faster, which would tighten the bar; the load makes the base slower and
the bar easier. A redraft on a quiet reference Mac should retake the readings.

Notes on the measure:

- `film2d` refuses #4368's bare role map `LOOK` (`{"ok": false, "code": "bad_look", "path": "status/pass"}`) because it
  wants a full look@1. The base ran under the shipped look `clean`. The fixture's marks use only fills, so the look sets
  their colours, not their cost. The new renderer is still judged under `LOOK`, as `frames2d`'s surface in
  `4368/README.md` names it.
- `cpu_ms` holds more than the encode: it also holds building the frame's marks and GPUI's latch and paint. Like the
  GPU upper bound, that makes the base reading slower, never faster.
- As a cross-check, the same build's `spike2d` (five runs of 300 frames after a warm-up run, load 62.2 → 59.2) read
  `handoff_ms` p50 0.0399, 0.0456, 0.0442, 0.0433, 0.0425 ms and p95 0.0464, 0.0511, 0.0499, 0.0460, 0.0452 ms. That's
  close to the old constant and some 700× below `film2d`'s frame, which shows that the handoff leaves out Vello GPU's
  work.

- `frames2d` is unknown at the base: `deep-gpu run` answers `{"code": "bad_input", "reason": "unknown call"}`, and the
  planted `allocates_each_frame` is refused `bad_input`, exit 2. Both tests fail at the base (`BASE-FAILURE.txt`).

## Criterion → test

| Criterion | Test |
|---|---|
| C3: 10,000 marks within 0.5 ms GPU and 0.5 ms CPU (p95, 300+ frames, 5 runs after warm-up), zero per-frame heap allocations after warm-up, p50 ≥ 2× better than the base's vello_gpu | `budget.test.ts` (timed). `tenThousandMarksDoc` at 1600 × 1000, drawn by `frames2d` from a `test-meter` build: one warm-up run, then five runs of 60 warm-up and 300 timed frames. `allocs` must be 0 in every timed frame. GPU p95 and CPU p95 are judged against 0.5 ms. Frame p50 (`gpu_ms + cpu_ms`) is judged against half the median of `BASE_VELLO_GPU_FRAME_P50_MS`, the five base readings above, by `judge`. A miss off a reference Mac (`notReferenceMac`), under load (`loadReading`), or within the margin is `INCONCLUSIVE` (`inconclusive`), with every reading and the load printed. Planted twin: `allocates_each_frame` counts an allocation in every frame. |

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/4368-redraft-c3 --no-file-parallelism
npx tsc -p tests/acceptance/4368-redraft-c3/tsconfig.json
```

The file builds `deep-gpu --features test-meter` once with cargo (`../4368/helpers.ts`'s `useBuilds`). It draws on the
Mac's Metal device. `lane.json` puts the folder in `alone` and lists `budget.test.ts` as `timed`. `BASE-FAILURE.txt` is
the run at the base. A run with `--root` may leave Vitest's cache in this folder's `node_modules/.vite`; delete it.
