# Acceptance tests for #5661: exported 2D separations print through shapes drawn over them

Written first, blind, from issue #5661 (its opening, Where, Scope and two acceptance criteria), #3890 which it depends
on, and base commit `dad329a393` ("Merge pull request #5696 …"), by a job that never saw an implementation, branch or
PR for #5661. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- Issues #5661 and #3890. `node scripts/design-section.mjs --issue 5661` names no section; #3890 is closed, so the
  script reads none for it either.
- At the base, for names and shapes only: AGENTS.md; `tests/acceptance/3890/` (README, `helpers.ts`,
  `knockout.test.ts`, `goldens.test.ts`, `lane.json`, `twins.json`); `tests/acceptance/157/` (README, `helpers.ts`);
  `tests/acceptance/501/helpers.ts`; `tests/acceptance/1163/helpers.ts` (the `png_seq` export call);
  `tests/acceptance/152/fixtures/scene.json`; `packs/print-1.0.0/pack.json`; `crates/deep-show/src/print.rs`
  (`printed`, `print_look`, `print_part`), `export.rs` (`export_drawn`, `printed_frame`), `export/run.rs` (the
  `png_seq` target), `scene3d/look.rs` (`look_def_of`: the look a document names by asset), `main.rs` (the scenario's
  `planted` parse); `crates/deep-canvas-marks/src/print.rs` (`is_identity`); `scripts/proof-change.mjs`
  (`criterionId`), `proof-runs.mjs` (`twins.json`), `lanes-lists.mjs` (`lane.json`'s keys).

## Run them

```sh
npm ci   # once, under scripts/lease, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5661 --no-file-parallelism --testTimeout=3600000
npx tsc -p tests/acceptance/5661/tsconfig.json
```

Both files build a debug `deep-show` with `cargo build --locked --bin deep-show --no-default-features --features full`
(#501's `useShow`); `ac2-scene.test.ts` also builds a debug `deep-gpu` (#3890's `useDeepGpu`). Both honour
`CARGO_TARGET_DIR`. The folder runs alone by its own `lane.json`: both files run the print pass on the machine's GPU,
and `ac2-scene.test.ts` is slow (fourteen 1080p exports through a debug build). A run that finds no GPU for the print
pass (the export answering `gpu_unavailable`, `print_unavailable` or `software_adapter_unavailable`, or `deep-gpu`
answering `unsupported_platform`) fails `INCONCLUSIVE:`, never passing.

## Files and criteria

| Criterion | File | Test | Fails at the base on |
|---|---|---|---|
| `#5661.4f352030` | `ac1-knockout.test.ts` | an export of a paper-colored rect drawn over a solid separated rect shows the paper within one code value | the ink exported through the paper rect |
| | | an export of the same paper-colored rect drawn under the separated rect shows the ink | nothing: it passes at the base and holds that the fix doesn't knock out an ink drawn over a shape |
| | | a planted export that prints hidden coverage fails the paper check, naming the pixel | the scenario's `planted: "prints_hidden_coverage"` refused as an unknown planted value |
| `#5661.21fde2cb` | `ac2-scene.test.ts` | each print@1 look's exported frame of the shared scene matches the canvas's `film2d` frame within the export's standard floor where a shape in an unseparated role lies over an ink | the export shows the canal's ink through the barge's cabin and the dyke's through the mill's foot, where `film2d` (since #3890) shows them |

`twins.json` names `prints_hidden_coverage` for both criteria.

## The surface, and every name chosen

The base's `deep-show run` with a scenario on stdin (#501's `scenario`, `present`, `runShow`), the `export` call with
`video: {codec: "png_seq"}` (#501, #1163), its `range` as `["<n>f", "<n+1>f"]` and `frame_rate`; and the base's
`deep-gpu run` with `film2d` (#3890's `runGpu`, `film2d`, `flatLook`, `packs`). No new call or field. Chosen here, each
*(chosen)*:

- **`planted: "prints_hidden_coverage"`** *(given by the implementer)*: the scenario's `planted` key; each
  separation's coverage is its role's whole marks, whatever is drawn over them, as at the base.
- **The export path** *(chosen)*: an opaque 2D export through `printed_frame`, the document naming its look by asset
  (`look: {asset: "<id>@1", theme: "light"}`, the look's bytes in the evidence store), written as `png_seq` so the
  frame is read losslessly. PNGs are read by #3890's `decodePng`.
- **Paper-colored** *(chosen)*: criterion 1's look is #157's `lookOf` test look with its `ground` role white
  `#ffffff`, its `accent` cyan `#28aae6`, and one solid separation of `accent` (#3890's `solid`: halftone `solid`,
  offset `[0, 0]`, overprint `multiply`, anchor `plate`). The paper-colored rect is a rect of role `ground`, a role no
  separation prints. A 400 × 300 film of one frame, no sound: the ink rect `[100, 75, 200, 150]`, the paper rect
  `[150, 125, 100, 50]`; each box is read 2 px in from its edges.
- **Shows the ink** *(chosen)*: the multiply of the ink and the paper's 8-bit sRGB colors, as #3890 and #464 read it,
  within one code value.
- **Naming the pixel** *(chosen)*: the paper check's own failure names the first pixels inside the paper rect and
  their colors.
- **Each look** *(chosen)*: all fourteen looks of `packs/print-1.0.0`; each separates `accent`, `muted` and `ink`.
- **The frame** *(chosen)*: frame 30 at 30 fps, as #152 and #3890 draw the scene: `film2d` with `fps: 30, from: 30,
  frames: 1, capture: [30]`, the export with `frame_rate: [30, 1]` and `range: ["30f", "31f"]`.
- **Where a shape in an unseparated role lies over an ink** *(chosen)*: as #3890's goldens test finds it, two mask
  frames of the scene's items drawn black on white under a flat look through `film2d`, one of the items of a separated
  role (or none), one of the items of an unseparated role later in z-order than the first ink; the pixels both mark,
  less a 3 px edge so antialiasing at a shape's border isn't read. It must hold at least 2,000 pixels a look (the
  cabin over the canal and the mill's foot over the dyke hold about 12,000 at the base, by #3890's README).
- **The export's own tolerance** *(chosen)*: export.fidelity's floor at the export's default `video.quality`,
  `standard`: PSNR-Y 40 dB (docs/canvas-primitives.md, Export: `video.quality`), read here over that region only,
  luma by BT.709 weights on the 8-bit coded values. The failure names the look, the reading and its worst pixels.

## At the base

`BASE-FAILURE.txt`: the base run at `dad329a393` on the Spark did not reach the tests: no build grant came for the debug `deep-show` build within the hour AGENTS.md allows, so every test is unrun at the base (INCONCLUSIVE). The type-check passes.
