# Blind redraft of #5754's criterion: the export draws the print look as `film2d` does

Written blind, from issue #5754 (its opening, Where, Scope, acceptance criterion, Evidence and its one comment), #5661
which it depends on, and base commit `85e6785c48`, by a job that never saw an implementation, branch or PR for #5754.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a further blind redraft (design:
Dogfooding).

## What was read

- Issue #5754; `node scripts/design-section.mjs --issue 5754` names no section of `docs/*.md`.
- At the base, for names and shapes only: AGENTS.md; `tests/acceptance/5661/` (README, `helpers.ts`, `twins.json`);
  `tests/acceptance/5661-redraft-ac2/` (README, `ac2-scene.test.ts`, `lane.json`, `twins.json`, `tsconfig.json`);
  `tests/acceptance/3890/helpers.ts`; `tests/acceptance/501/helpers.ts` (`scenario`, `present`, `runShow`);
  `tests/acceptance/1961/helpers.ts` and `138/helpers.ts` (the `read` call); `tests/acceptance/152/fixtures/scene.json`;
  `packs/print-1.0.0/pack.json`; `crates/deep-show/src/shared/calls.rs` (`read`: the reply's `document`),
  `export.rs` (`export_drawn`, `printed_frame`), `time.rs` (`context_of`), `main.rs` (the `read` call's parse);
  `crates/deep-gpu-layer/src/film.rs` (`film2d`), `look_ops.rs` (`def_of`); `crates/deep-canvas/src/document/mod.rs`
  (`seed`); `scripts/proof-runs.mjs` (`twins.json`).

## Run it

The folder imports `../5661/helpers.ts`, `../501/helpers.ts` and `../3890/helpers.ts`, so it runs in a tree that holds
them.

```sh
npm ci   # once, under scripts/lease, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5754-redraft-3 --no-file-parallelism --testTimeout=3600000
npx tsc -p tests/acceptance/5754-redraft-3/tsconfig.json
```

The test builds a debug `deep-show` (`--no-default-features --features full`, #501's `useShow`) and a debug `deep-gpu`
(#3890's `useDeepGpu`); both honour `CARGO_TARGET_DIR`. The folder runs alone by its own `lane.json`: it runs the print
pass on the machine's GPU and is slow (fourteen 1080p exports through a debug build). A run that finds no GPU for the
print pass (the export answering `gpu_unavailable`, `print_unavailable` or `software_adapter_unavailable`, or
`deep-gpu` answering `unsupported_platform`) fails `INCONCLUSIVE:`, never passing.

## Files and criteria

| Criterion | File | Test | Fails at the base on |
|---|---|---|---|
| `#5754.21fde2cb` | `scene.test.ts` | each print@1 look's exported frame 30 at 30 fps of the shared scene matches `film2d`'s frame of the document the hub holds within the export's standard floor where a shape in an unseparated role lies over an ink | the export paints the mill's and the cabin's `ground` fill in their stroke's `ink`, where `film2d` draws paper with an ink outline (the issue: PSNR-Y 5.6–9.7 dB on main) |

`twins.json` names `fill_in_stroke_color` for the criterion: an export that dresses items by the print look but still
paints a filled and stroked path's fill in its stroke role's color. Its folder is the implementing session's.

## The surface, and every name chosen

The base's `deep-show run` with a scenario on stdin: `deep show` of the document (#501's `present`), then `read` of it
(the reply's `document`, the revision the hub holds, its writer layer stamped), then `export` with
`video: {codec: "png_seq"}`, `frame_rate: [30, 1]` and `range: ["60f", "62f"]`; and the base's `deep-gpu run` with
`film2d` (#3890's `runGpu`, `film2d`, `flatLook`, `PACKS`). No new call or field. Chosen here, each *(chosen)*:

- **The document each side draws** *(chosen)*: the scene's 2D film naming the look by asset (#5661's `namingLook`).
  The export draws it as the hub holds it; `film2d` draws the `read` reply's `document`, the same revision, under the
  pack look by its ID, so both sides draw one document with one writer layer, id and seed.
- **Each look** *(chosen)*: all fourteen looks of `packs/print-1.0.0`.
- **The frame and range** *(given by the issue)*: `60f..62f` at 30 fps, the literals counted at the scene's own 60 fps
  (its transport names no rate): the one export frame 30, at 1 s; `film2d` with `fps: 30, from: 30, frames: 1,
  capture: [30]`.
- **Where a shape in an unseparated role lies over an ink** *(as #5661's redraft)*: two mask frames drawn black on
  white under a flat look through `film2d`, one of the items of a separated role, one of the items of an unseparated
  role later in z-order than the first ink; the pixels both mark, less a 3 px edge, at least 2,000 a look.
- **The export's own tolerance** *(as #5661's redraft)*: PSNR-Y 40 dB, the export's `standard` floor, over that region
  only, luma by BT.709 weights on the 8-bit coded values. The failure names the look, the reading and its worst
  pixels.

## At the base

Not run here: this job may not build. At the base each look's export should draw frame 30 and the test fail on the
PSNR-Y check, each look's problem naming its reading under 40 dB, where the export shows the mill and the cabin solid
ink and `film2d` shows them paper with an ink outline.
