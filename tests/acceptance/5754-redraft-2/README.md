# Blind redraft for #5754: exports draw items dressed by the print look, as film2d does

Written blind, from issue #5754, the design and base commit `85e6785c48`, by a job that never saw an implementation,
branch or PR for #5754. `node scripts/design-section.mjs --issue 5754` names no section. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a further blind redraft (design: Dogfooding).

## What was read

Issue #5754; at the base, AGENTS.md; `tests/acceptance/5661-redraft-ac2/` (README, `ac2-scene.test.ts`, `lane.json`,
`tsconfig.json`, `twins.json`), which the issue names as its evidence; `tests/acceptance/5661/` (README, `helpers.ts`,
`lane.json`); `tests/acceptance/152/fixtures/scene.json` (the shared scene's 2D items and their paint roles);
`crates/deep-show/src/time.rs` (`context_of`, `resolve_time`); `scripts/proof-runs.mjs` (`twins.json`).

## Run it

The folder imports `../5661/helpers.ts`, so it runs in a tree that holds that folder.

```sh
npm ci   # once, under scripts/lease, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5754-redraft-2 --no-file-parallelism --testTimeout=3600000
npx tsc -p tests/acceptance/5754-redraft-2/tsconfig.json
```

The test builds a debug `deep-show` (`--no-default-features --features full`, #501's `useShow`) and a debug `deep-gpu`
(#3890's `useDeepGpu`); both honour `CARGO_TARGET_DIR`. The folder runs alone by its own `lane.json`: it runs the print
pass on the machine's GPU and is slow (fourteen 1080p exports through a debug build). A run that finds no GPU for the
print pass (the export answering `gpu_unavailable`, `print_unavailable` or `software_adapter_unavailable`, or
`deep-gpu` answering `unsupported_platform`) fails `INCONCLUSIVE:`, never passing.

## Files and criteria

| Criterion | File | Test | Fails at the base on |
|---|---|---|---|
| `#5754.21fde2cb` | `print-look-scene.test.ts` | each print@1 look's exported frame 30 at 30 fps of the shared scene matches the canvas's `film2d` frame within the export's standard floor where a shape in an unseparated role, the mill's ground-filled, ink-stroked path among them, lies over an ink | the export draws the mill's path in its stroke role's ink, solid, where `film2d` draws paper with an ink outline; the issue reads PSNR-Y 5.6–9.7 dB |

`twins.json` names `fill_in_stroke_color` for the criterion: an export that dresses items by the print look but still
paints a filled and stroked path's fill in its stroke role's color.

## The surface, and every name chosen

The issue's evidence surface, unchanged *(chosen)*: the base's `deep-show run` with the `export` call, `video: {codec:
"png_seq"}`, the document naming its look by asset; the base's `deep-gpu run` with `film2d`.

- **Each look** *(issue)*: all fourteen looks of `packs/print-1.0.0`, each side drawing the shared scene's 2D film
  (`tests/acceptance/152/fixtures/scene.json`).
- **The frame** *(chosen)*: frame 30 at 30 fps: `film2d` with `fps: 30, from: 30, frames: 1, capture: [30]`; the
  export with `frame_rate: [30, 1]` and `range: ["60f", "62f"]`, the literals counted at the scene's own 60 fps (its
  transport names no rate, `context_of`'s default), the range the issue cites.
- **Where a shape in an unseparated role lies over an ink** *(chosen)*: two mask frames of the scene's items drawn black
  on white under a flat look through `film2d`, one of the items of a separated role (or none), one of the items of an
  unseparated role later in z-order than the first ink; the pixels both mark, less a 3 px edge, at least 2,000 pixels a
  look. The mill (fill `ground`, stroke `ink`) over the dyke and the cabin over the hull fall in it; the test first
  holds that the scene's mill is still filled in `ground` and stroked in `ink`.
- **The export's own tolerance** *(chosen)*: PSNR-Y 40 dB, the export's `standard` floor, over that region only, luma
  by BT.709 weights on the 8-bit coded values. The failure names the look, the reading and its worst pixels.

## At the base

Not run here: this job may not build. At the base the test should fail on the PSNR-Y check in every look, as the issue's
run of `5661-redraft-ac2` does (5.6–9.7 dB), where the export shows the mill's foot in ink that the canvas's frame
shows as paper.
