# Blind redraft of #5661's AC2: the export's range on its frame grid

Written blind, from issue #5661, #3890 which it depends on, and base commit `dad329a393`, by a job that never saw an
implementation, branch or PR for #5661 other than the first blind draft (`f0eb25b2c6`, `tests/acceptance/5661/`). The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a further blind redraft (design:
Dogfooding).

## Why a redraft

The first draft's `ac2-scene.test.ts` could not run: its first export, look `print.relief_cut`, was refused before any
pixel, at the base and with a candidate fix alike:

```
{"code":"not_whole_frames","t":364560000,"frame":23520000,"outcome":"refused"}
```

It asked for `frame_rate: [30, 1]` and `range: ["30f", "31f"]`. At the base the export's `frame_rate` sets only its
frame grid (`crates/deep-show/src/export/run.rs`, `on_grid`); the range's literals resolve through `resolve_time`
against the document's own rate (`crates/deep-show/src/time.rs`, `context_of`), and the scene's transport,
`{"span": "12s"}`, names none, so they count frames at the default 60 fps. With 705,600,000 flicks a second:

| Literal | Flicks (60 fps frames) | On the 30 fps grid (23,520,000 a frame) |
|---|---|---|
| `30f` | 30 × 11,760,000 = 352,800,000 | frame 15 |
| `31f` | 31 × 11,760,000 = 364,560,000 | 15.5: `not_whole_frames` |
| `60f` | 60 × 11,760,000 = 705,600,000 | frame 30 |
| `62f` | 62 × 11,760,000 = 729,120,000 | frame 31 |

So this redraft asks for `range: ["60f", "62f"]` with `frame_rate: [30, 1]`: the one export frame 30, at 1 s, the time
of `film2d`'s frame 30 at 30 fps (`fps: 30, from: 30, frames: 1, capture: [30]`), the frame #152 and #3890 draw. Even
had the first draft's range landed, `["30f", "31f"]` would have exported the scene at 0.5 s, not the canvas's frame.

## What was read

What the first draft's README lists, and its files at `f0eb25b2c6`; at the base, `export/run.rs` (`on_grid`, the
`Span::Between` range), `time.rs` (`resolve_time`, `context_of`) and `crates/deep-canvas/src/grammar/time.rs`
(`FLICKS_PER_SECOND`, `frame_flicks`, `Span::resolve`).

## Run it

The folder imports `../5661/helpers.ts`, the first draft's helpers, so it runs in a tree that holds both folders.

```sh
npm ci   # once, under scripts/lease, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5661-redraft-ac2 --no-file-parallelism --testTimeout=3600000
npx tsc -p tests/acceptance/5661-redraft-ac2/tsconfig.json
```

The test builds a debug `deep-show` (`--no-default-features --features full`, #501's `useShow`) and a debug `deep-gpu`
(#3890's `useDeepGpu`); both honour `CARGO_TARGET_DIR`. The folder runs alone by its own `lane.json`: it runs the print
pass on the machine's GPU and is slow (fourteen 1080p exports through a debug build). A run that finds no GPU for the
print pass (the export answering `gpu_unavailable`, `print_unavailable` or `software_adapter_unavailable`, or
`deep-gpu` answering `unsupported_platform`) fails `INCONCLUSIVE:`, never passing.

## Files and criteria

| Criterion | File | Test | Fails at the base on |
|---|---|---|---|
| `#5661.21fde2cb` | `ac2-scene.test.ts` | each print@1 look's export of the shared scene's frame 30 at 30 fps, its range on the export's frame grid, matches the canvas's `film2d` frame within the export's standard floor where a shape in an unseparated role lies over an ink | the export shows the canal's ink through the barge's cabin and the dyke's through the mill's foot, where `film2d` (since #3890) shows them |

`twins.json` names `prints_hidden_coverage` for the criterion.

## The surface, and every name chosen

As the first draft's README, with one change *(chosen)*: **the frame** is frame 30 at 30 fps, `film2d` with `fps: 30,
from: 30, frames: 1, capture: [30]`, the export with `frame_rate: [30, 1]` and `range: ["60f", "62f"]`, the literals
counted at the scene's own 60 fps. The region (the items of an unseparated role later in z-order than the first ink,
over the inks, less a 3 px edge, at least 2,000 pixels a look) and the tolerance (PSNR-Y 40 dB, the export's
`standard` floor, over that region only) are the first draft's.

## At the base

Not run here: this job may not build. At the base each look's export should now pass the grid and draw frame 30, and
the test should fail on the PSNR-Y check, each look's problem naming its reading under 40 dB and its worst pixels,
where the export shows an ink through the cabin and the mill's foot that the canvas's frame covers.
