# Acceptance tests for #4653: a 3D material operator with an image input draws on a 16-texture device

These were written first and blind. The job saw only issue #4653, the design and base commit `5aee25592`. No
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4653 as given to this job: its title, What happens, Effect and Expected.
- The design, `docs/canvas-primitives.md`: Operator input (`texture: sha256`, and a texture input counts as one of an
  operator's 8 textures), Operator output (`base_color: vec3`, linear), Operator cost and limits (`operator_limit`,
  `operator_compile` in the issue list, `≤ 8 textures … per operator`), the closed step list (`uv0`, `sample(tex, uv,
  lod)`, `sample_grad(tex, uv, dx, dy)`), Builder: uv (box picks each face's dominant axis), and Material: texture
  maps (a PNG map decodes to RGBA8). Also AGENTS.md and GLOSSARY.md.
- The base, read for surfaces only and never for expected values: `crates/deep-gpu-layer/src/main.rs` (`run`,
  `refused`), `view3d.rs` (the `operator_compile` refusal), `view3d/parse.rs` (`targets`, `assets`),
  `crates/deep-scene3d-render/src/op.rs` and `maps.rs` (how an operator's image input binds),
  `crates/deep-gpu/src/device.rs` (the device's requested limits), `crates/deep-canvas/src/steps.rs` (`uv0@1`,
  `sample_grad@1`). For form: `tests/acceptance/431/` (helpers, `backdrop.test.ts`, README) and `tests/acceptance/429/`.
  Their helpers are copied into `helpers.ts` here, cut to what these tests use; nothing is imported across folders.

## Run them

```sh
npm ci
NODE_OPTIONS=--conditions=development CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4653 --configLoader runner --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4653/tsconfig.json
```

Run from the checkout's root with `cargo` on PATH. `--conditions=development` and `--configLoader runner` let
`vitest.config.ts` load its workspace packages from source in a checkout whose packages aren't built; after
`npm run build --workspaces` neither is needed. The file builds `deep-gpu` once (`cargo build --locked --bin
deep-gpu`), copies it out of `target/debug` and fails each test if the build failed. Each test writes into its own
temporary folder and deletes it. `lane.json` runs the folder alone, since it draws on the shared GPU, and marks
`image-input.test.ts` slow for its build. Off macOS a test fails with `INCONCLUSIVE:`, never passing.

## The surface under test

`deep-gpu run` with one JSON line `{"out", "calls": [view3d]}`, the `view3d` call as at the base: `doc` (a scene
document's path), `look`, `size`, `frames: 1`, `capture: [0]`, `targets: ["linear"]` and `assets: {sha256: path}`
holding the PNG. The reply's `frames[0].linear` names `<sha>.f32` under `out`, f32 RGBA rows top-down.

The fixture (`helpers.ts`, `imageFaceDoc`): a 128 × 128 view, an orthographic camera along −Z at 100 px/m, a black sky
with no ambient, one `mark.box@1` 0.64 × 0.64 × 0.02 m whose front face fills [32, 96) × [32, 96) px, its
`material@1` unlit with `base_color` white and `op: "imageop"`, and the item `gpu.material@1` `imageop`: inputs
`img0` (and `img1`), each `{type: "texture", from: {texture: "<sha256>"}}` of a 16 × 16 8-bit RGBA PNG of one flat
colour; steps `uv: uv0@1`, `s<k>: sample@1 {tex, uv}` (or `sample_grad@1 {tex, uv, dx: g0, dy: g0}` with `g0` the
const vec2 (0, 0)), split and composed to a vec3, summed when there are two, written to `base_color`. The look is tone
map none at unit exposure, no bloom, no deband, so the linear target holds the base color.

## Criteria to tests

The issue has no checklist; its Expected paragraph is the criterion. Its ID is the first 8 hex digits of SHA-256 of
that text, trimmed and whitespace collapsed.

| Criterion | Test (`image-input.test.ts`) | Judged |
|---|---|---|
| AC1 `#4653.69594a14`: "Either the 3D material path draws with one image input on a 16-texture device, or `check_operator`/`view3d` refuses it with a named code and not a device validation error." | `a plain sample@1 of one magenta image at uv0@1 …` | `view3d` answers without a `code`, and every face pixel 3 px inside its edges reads linear (1, 0, 1) within 2/255 a channel |
| the same, with an operator reading two images (the issue's Effect) | `an operator sampling two images, red and blue, …` | as above, each pixel (1, 0, 0) + (0, 0, 1) |
| the same, for `sample_grad@1` (the issue's Effect names it) | `sample_grad@1 of one cyan image …` | as above, (0, 1, 1) |

The wrong program is the base itself: the device refuses the operator's pipeline with `operator_compile` and wgpu's
"Too many bindings of type SampledTextures … limit is 16, count was 17". `BASE-FAILURE.txt` holds the suite's run
at the base.

## Readings where the issue and design leave a choice

- **A refusal does not pass.** The Expected paragraph allows a named refusal, but the title and Effect say `sample@1`,
  `sample_grad@1` and `triplanar_sample@1` should read an image in a 3D material, the design lets an operator hold up
  to 8 textures, and `check_operator` already accepts these graphs. A refusal of one image input would make every
  image read in a 3D material unusable, which is the bug the issue reports. So these tests require the draw. If the
  owner rules a named refusal acceptable, that is a redraft of these tests, not an edit.
- **Colour space.** The design says a PNG map decodes to RGBA8 and base color is linear, but doesn't say in so many
  words whether an operator's image input decodes from sRGB or reads as stored. The images here use only 0 and 255 a
  channel, which both readings map to linear 0 and 1, so the expected value holds either way and the tests don't
  hang on that choice.
- **Distinct from a stand-in.** Each expected colour differs from white (1, 1, 1) and from the material's own white
  base color, so an image input bound to a white stand-in, or an operator dropped and the material drawn without it,
  fails.
- **2 codes** is 2/255 of linear light a channel; **3 px inside** keeps the face's anti-aliased edges out.
- `triplanar_sample@1` belongs to #4009 and isn't at the base, so it isn't tested here.

## Not asserted, because no criterion says so

The device's own limits, the web player's limits, `check_operator`'s reply for these graphs, and how many sampled
textures the scene3d fragment stage binds.
