# #2372 acceptance tests, blind redraft a: AC6's work per frame

Blind redraft of one clause of windoliver/deepbuild#2372 ("Sprites written as rows"), AC6's last clause: **a piece that
draws a flipbook made from rows gains no work per frame over one drawn from files**. Not AC6's two timed budgets, not
the other criteria. Written at base `2a831022ca` from the issue, its design sections, `AGENTS.md`, the owner's brief
for this redraft and the base commit alone. No implementation of #2372 and no other draft of these tests was seen. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

## What was read

- Issue #2372: Scope, Fields, the six criteria, Proof, and the owner's comment that `sprite.rows` exists at the base
  (built in #2376's PR, `deep-rows@1.0.0`).
- `node scripts/design-section.mjs --issue 2372`: Scenes, physics and the canvas core; Asset job: pixel kinds (its
  as-built notes); Pack: pixel@1; Check input: pixel kinds. In `docs/canvas-primitives.md` also Image `image@1`, Mark
  set: atlas tiles, and Frame and group: flip.
- At the base, for names and shapes only: `crates/deep-show/src/frames.rs` (a frame's `ran`, `allocs` and
  `pixel_hash`), `crates/deep-show/src/counting.rs`, `crates/deep-canvas-marks/src/modules/atlas_frame.rs`,
  `crates/deep-canvas-motion/src/held.rs`, the head of `packages/jobs/asset-tools/pixel/run-rows.mjs`,
  `packages/jobs/import/sprites/sprites.mjs` (how the base plays a flipbook), and the suites `2376`, `195/jobs`,
  `2386`, `535`, `467`, `1653`, `3569`.

## Criteria to tests

The ID is `#2372.` plus the first 8 hex of the SHA-256 of the checkbox's text, trimmed, whitespace collapsed.

| Clause | ID | Test (file: title) |
|---|---|---|
| AC6, last clause | `#2372.844a7868` | `ac6-flipbook-work.test.ts`: `AC6 #2372.844a7868 once loaded, a piece playing a 4-pose walk made by sprite.rows runs no more operators and makes no more allocations in any of 60 frames than the same piece playing the walk from a PNG file` |

## What the test holds

- **The flipbook** (`fixtures.ts`, built in code): a walk of four distinct 16 × 16 poses, written as rows side by side,
  so one frame of 16 rows of 64 characters is the walk's strip of four square frames. A legend of six characters (`.`
  for `none`, five palette indices) over a five-color palette given as a list.
- **From rows**: `run-rows.mjs` is run as #2376's suite runs tools, `{params, inputs}` on stdin, with `{palette, cell:
  [64, 16], legend, frames: [the strip's rows]}`. It must not refuse and must write `frame.0`; those bytes, unchanged,
  are the piece's asset.
- **From a file**: the same pixels encoded as a PNG by #467's encoder (`encodeRgbaPng`), so the file holds other bytes
  than the job's.
- **The piece** (the same for both, only the asset hash differs): a 60 fps film whose one `marks@1` atlas row plays
  the strip's four 16 × 16 cells with `frames` 4 at `frame_rate` 10, a pose every 6 frames, the form the base's sprite
  import writes for a clip (Mark set: atlas tiles).
- **The run**: one `deep-show run` (#2386's scenario and calls) shows both pieces, asks `frames` for 60 frames of each
  (loading), then three more times for 60 frames of each, rows and file in turn (loaded), and last for one 24-frame loop
  of each with pixels.
- **The verdict**: both pieces are presented; over the loop both draw the same pixel hash frame by frame, four distinct
  pictures; and in each of the 60 frames the rows piece's least `ran` and least `allocs` over the three loaded passes
  are at most the file piece's. The test prints every frame's `ran:allocs` of the loading pass and of the loaded least,
  for both pieces, as its reading.

## The base fact, as given in the brief

On the base, `deep-show`'s `frames` call counts every heap allocation the whole process makes while a frame runs
(`crates/deep-show/src/counting.rs`, `count_allocations`, read in `crates/deep-show/src/frames.rs`). The first frame a
piece draws also loads and decodes its image assets, so that frame's count follows the bytes of those files: two PNG
files of the same pixels, encoded differently, can decode with a different number of allocations.

So the loading pass is not compared. Its first frame decodes each piece's own PNG, which is work once per asset, not
per frame, and follows how each file is encoded; and the piece shown first also pays the process's one-time work. A
probe at the base, rows piece first, read frame 0 as `9:4766` from rows and `5:587` from the file, and frame 1 as
`2:528` and `2:526`. The loaded passes repeat the same 60 frames after the strip is decoded.

Because the count is the whole process's, another thread's allocation now and then lands in a frame: the same probe
read 524 allocations in almost every loaded frame of both pieces and 525 in a few, at no fixed frame. Such a count only
adds, so each frame's work is its least over three passes; a gain the rows piece makes in a frame shows in every pass
and so in its least.

## Readings this redraft chose

- *(chosen)* "A piece that draws a flipbook" is a film that plays its frames in time, and the base plays a flipbook as
  an atlas row's `frames` over one image's cells, as the sprite import's own clips do. The rows therefore write the
  walk's poses side by side, one frame the issue's limits allow (64 × 16 px), a strip of square frames as the pixel
  checks read one, and the piece draws the job's bytes with no other job between the rows and the piece.
  - A first version played the job's four `frame.<i>` assets as `image@1` children of a group with `flip` keys. At the
    base `deep-show`'s frames drew all four children at once in every frame (one picture, and no operator or
    allocation after the first frame), so that piece plays no flipbook; it was dropped.
  - Packing the four `frame.<i>` assets with `atlas.pack` first would re-encode both sources into the same atlas and
    measure nothing of the rows.
- *(chosen)* "Work per frame" is `deep-show`'s per-frame `ran` and `allocs`, as #195's AC8 reads it; "gains no work" is
  at most the file piece's in each frame, never a total that could hide one frame's gain.
- *(chosen)* The count is read on any machine: it counts operators and allocations, never time, so it isn't held to the
  reference Mac as AC6's two timed budgets are.

## A wrong program it fails

A flipbook from rows that costs a frame more than one from a file: rows read or decoded again while a frame draws, a
frame written as an image the canvas plays as a moving source, or any extra operator in the piece made from rows. Each
shows in every loaded pass as a frame where the rows piece's `ran` or `allocs` passes the file piece's, which the test
names with both counts. A job that draws other pixels than the rows say fails the pixel-hash step, naming both pieces'
hashes. The criterion names no planted twin for this clause, and none was run.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2372-redraft-a \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2372-redraft-a/tsconfig.json
```

`deep-show` is built when the test reaches it, through #195's `built` (#3569's `binary`: `scripts/throttle.mjs build`
and `scripts/lease`) into this checkout's `target/`. No hub, no network, no model call. The folder runs alone
(`lane.json`) because it builds and runs that binary.

## What was run

At the base `2a831022ca`, with `deep-show` built there: the test passes (`BASE-RUN.txt`). Loaded, every frame of both
pieces reads 2 operators and 524 allocations; both draw the same four pictures. The type check passes, and
`node scripts/alone-lint.mjs` names nothing of this folder.

Not run: a planted wrong program (the criterion names none for this clause), the implementation's head (not seen),
and a second machine.
