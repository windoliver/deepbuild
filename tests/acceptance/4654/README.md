# #4654 acceptance tests: a pass operator's image input in `view3d`

Written blind at base commit `5aee25592`, from issue #4654, the design's "Operator input" section, `AGENTS.md` and
`GLOSSARY.md`. The job saw no implementation: no other commit, branch, worktree or pull request.

## What was read

- Issue #4654: what happens, and what is expected.
- `docs/canvas-primitives.md`, Operator input: `texture: sha256` as an operator input's `from`.
- `AGENTS.md` (Proof, invariant 2), `GLOSSARY.md`.
- At the base: `crates/deep-effects-render/src/docops/methods.rs` (`view_of`, which has no arm for an image by hash),
  `crates/deep-gpu-layer/src/effects.rs` (`reference_of`: `check_operator` reads the PNG as RGBA8, each channel ÷ 255
  as linear data, and refuses an image missing from `assets` with `asset_missing` at `inputs/<name>`),
  `crates/deep-gpu-layer/src/main.rs` (`refused`), `crates/deep-gpu-layer/src/textures.rs` (a material map missing
  from `assets` is refused with `asset_missing`), and `tests/acceptance/431/` (helpers, velocity test, README), whose
  patterns `helpers.ts` copies.

## Criteria to tests

Both tests are in `image-input.test.ts`. The scene is 64 × 64 px: a black sky, an unlit grey wall at linear 0.5 that
fills the view, and a composed `gpu.pass@1` called `show` whose one texture input `picture` is
`{"from": {"texture": "<sha256 of the PNG>"}}`. The pass returns `load@1(picture, pixel)`. `view3d` reads
`show.color` as f32. The PNG is 64 × 64 RGBA8 with alpha 255. Red is 4x, green is 4y, and blue is 230 where x < 32
matches y < 32 and 20 elsewhere. No pixel of it is the frame's grey.

1. **A pass's image input is the image, not the frame.** The call holds the PNG in `assets`. The test passes if either
   of the two outcomes the issue allows happens:
   - The call is answered and every pixel of `show.color` equals the PNG's pixel, each channel ÷ 255, alpha 1, within
     1/255 + 1/1024. That is how `check_operator`'s `reference` reads the image: linear, not sRGB-decoded.
   - `view3d` refuses the call with a `code`, and its reply names the input `picture`.

   It fails when the output is the frame's color.
2. **An image the call's assets don't hold is never drawn as something else.** The same document runs with
   `assets: {}`. `view3d` must refuse with a `code` that names `picture`, and must draw no frames. At the base the call
   is answered and the frame's grey is drawn, so this test adds proof beyond test 1.

The base never reads the image, so the sRGB-or-linear question could not be settled from a run there. The expected
values follow the design and `check_operator`'s linear ÷ 255 reading.

## How it runs

```sh
npm ci   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/4654 --no-file-parallelism
npx tsc -p tests/acceptance/4654/tsconfig.json
```

`npx vitest run tests/acceptance/4654` from the root doesn't start in a fresh checkout: the root config imports
`@deepbuild/config-eval`, which needs `npm run build` first. `--root` avoids that. The file builds `deep-gpu` once and
draws on the Metal device. `lane.json` runs it alone. `BASE-FAILURE.txt` holds the run at the base.
