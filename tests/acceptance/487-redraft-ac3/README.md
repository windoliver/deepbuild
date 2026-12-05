# Blind redraft of #487 criterion 3's bounds test: the clamp read at the tip

Written blind from issue #487 (its body only), the design sections it links (`node scripts/design-section.mjs --issue
487`), `docs/canvas-primitives.md`'s Operator output (a material operator's `vertex_offset` "moves each vertex in object
space by at most `offset_max`"), the base commit `2d3d772a4` ("Merge pull request #4831 …") and the first draft in
`tests/acceptance/487/` (its README, `helpers.ts`, `ac3-vertex-offset.test.ts`, `lane.json`, `tsconfig.json`,
`twins.json`), by a job that never saw an implementation of #487, another branch, pull request or worktree. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## The dispute

The first draft held the clamped blade's drawn centre 0.95 m up to 0.3 m, but a per-vertex offset on a box blade
interpolates between its base (0) and its clamped tip (0.3 m), so it draws 0.95 × 0.3 = 0.285 m there; this redraft
reads the clamp where the tip draws, the blade's top row of object-ID pixels, which any per-vertex clamp meets.

## Criterion to test

Criterion `#487.291d31a7` (the issue's third). This folder replaces only the first draft's first AC3 test; its second
(the picks and `ids_without_offset`) and every other test stand.

| ID | File | What it asserts |
|---|---|---|
| AC3 `#487.291d31a7` | `ac3-bounds.test.ts` | The field's `grass_edge` (base 0.25 m left of the frustum, tip swaying 0.3 m in) holds pixels in the object-ID target; `grass_far` (asked 0.5 m, `offset_max` 0.3): its top row of ID pixels lies at its 1 m tip within 0.01 m and is centred 0.3 m ± 0.01 m from rest, with an `operator.offset_clamped` notice naming `sway_far`; `sway_free` (no `offset_max`) refused naming `offset_max` and `sway_free`; the scene audit FAILs on the control `grass_inside` in the wall (`geometry.overlap`, `grass_inside` and `wall`) and raises nothing on `grass_sways_in`; `--planted cull_ignores_offset_max` fails naming `grass_edge` |

What changed from the first draft: only the clamp reading. At the tip (the pixel row centred 0.9975 m up) a clamp per
vertex draws 0.299 m whether the blade has two rows of vertices or more; an unclamped 0.5 m sway draws 0.499 m and no
offset draws 0, so both still fail. Fixtures, surfaces, the planted twin and every other check are the first draft's,
imported from `../487/helpers.ts` (its Assumed surfaces 4, 5, 6 and 8).

## Run it

```sh
npm ci --ignore-scripts
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/487-redraft-ac3 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/487-redraft-ac3/tsconfig.json
```

It builds `deep-gpu` and `deep-show` (`--no-default-features --features full`) through `scripts/lease` as the first
draft's helpers do, and draws on macOS's Metal device; off macOS it fails with a message starting `INCONCLUSIVE:`. The
lane is in `lane.json`. Its run at the base is in `BASE-FAILURE.txt`.
