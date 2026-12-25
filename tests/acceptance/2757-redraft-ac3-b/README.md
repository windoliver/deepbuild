# Acceptance test for #2757, criterion 3: a light's bloom through a stereographic lens

Written blind, without sight of any implementation, from issue #2757 (its scope, third criterion and Proof line), the design
sections it links and the base commit `6097de64ea`. No other branch, worktree or pull request was read. The implementer
never edits these files; a dispute goes to a blind redraft (AGENTS.md, Proof).

Read for patterns: `tests/acceptance/2758/`, `4010/`, `418/` (the `pre_tone` target, bloom on a dot) and `468/` (an emissive
ball on a black sky). Read at the base for what its calls take and what its bloom does, never for an expected value:
`crates/deep-gpu-layer/src/view3d_args.rs`, `crates/deep-canvas-effects/src/shipped.rs` and
`crates/deep-effects-render/src/glow.rs`.

| AC | ID | File | Test | Planted twin |
|---|---|---|---|---|
| 3 | `#2757.2c8609a6` | `bloom.test.ts` | the bloom of a light 45° off the axis is a disk whose two axes agree within 2% | `lens_blooms_flat_view` |

`disk.ts` holds the expected values and the checker and needs no program; `scene.ts` the document and the looks;
`helpers.ts` builds and drives `deep-gpu`.

## What is drawn

- A 1920 × 1080 frame through `camera@1` with `fov: 96` and `lens: {mapping: "stereographic"}`, at the origin, looking along −Z.
- "A point light" is read as something that shows: a `ball@1` of 4 cm radius, 10 m away and 45° off the axis, which emits
  linear radiance 400 on a black sky. It draws about 10 px wide. A `light.point@1` has no body, so it has no bloom.
- The spoke goes 25° up from the frame's horizontal. The criterion names no direction. The light then sits 893.1 px from the
  center and about 150 px from the nearest edges. On a horizontal spoke it would sit 67 px from the edge, and the bloom of a
  right program is cut there: in the made-up frames below its axes then part by 4%.
- The criterion names no final, so the real-time frame alone is read.
- Two frames in one run: one whose look has `bloom: {intensity: 0.04, radius: 0.85}`, the design's defaults, and one with
  `bloom: none`. Neither has a tone map, `ao`, a finish or deband.

## What is read

`pre_tone`, the linear image after bloom and before the tone map, as luminance. The disk is the brightest 5,027 pixels, the
area of a circle 80 px across, so the reading doesn't depend on how bright the light or its bloom is. Its axes come from the
second moments of those pixels: the long and short axes at any angle, and the lengths along and across the spoke.

The checker fails, with a reason each:
- when the light draws nothing with bloom off, or covers over a tenth of those pixels by itself;
- when bloom lights fewer than 5,027 pixels, so a frame without bloom never passes;
- when the disk's center is over 2 px from r = 2f·tan(45° ÷ 2) = 893.1 px along the spoke, the issue's own figure. A program
  that ignores `mapping` also draws a round bloom, 28.6 px away from there;
- when the long axis is over 1.02 times the short one, naming the bloom pass.

The twin must fail on that last reason alone, with the disk 1.41 ± 0.05 times as long across its spoke as along it. 1.41 is
the issue's; it is 1 ÷ cos 45°, what the resample does to a small circle of the flat view there. The 0.05 is this suite's.

## Surfaces expected beyond the issue's text

- `deep-gpu run --planted lens_blooms_flat_view`: the program whose bloom runs on the flat view, before the resample. All
  else is right in it, the light's place included.
- `view3d` writes `pre_tone` for a mapped lens at the frame's size, 1920 × 1080, not the flat view's.
- A document with this lens in the `showpiece` budget class is drawn, not refused.

## The checker, shown to work

On made-up frames, where a script outside this folder ran the base's bloom steps as `shipped.rs` lists them:

| Frame | Across ÷ along | Long ÷ short | Verdict |
|---|---|---|---|
| bloom on the mapped frame | 1.001 | 1.001 | passes |
| bloom on the flat view, then the resample | 1.413 | 1.413 | fails, naming the bloom pass |
| a plain falloff stretched 1.019 times | 1.019 | 1.020 | passes |
| the same, 1.021 times | 1.021 | 1.021 | fails |
| the same, 1.41 times | 1.412 | 1.412 | fails |
| a flat 96° frame, `mapping` ignored | 0.994 | 1.006 | fails, 28.6 px from its place |
| an equidistant lens | 1.002 | 1.002 | fails, 6.9 px from its place |
| bloom off | | | fails, 100 of 5,027 pixels lit |

With other lights (8 to 12 px wide, radiance 50 to 4,000) and other spokes (20° to 27°), the right order read 1.005 at most.

On bloom the base drew, through cameras with no mapping, the same light 45° off the axis on the same spoke:

| Frame | Across ÷ along | Long ÷ short | Verdict |
|---|---|---|---|
| a 2600 × 1464 flat view with the lens's own f, which covers the mapped frame | 0.992 | 1.008 | round, within 2 px of f·tan 45° = 1,078.1 px, where a flat view draws it |
| that frame's pixels put through r = 2f·tan(θ ÷ 2) by the outside script: the twin's order | 1.412 | 1.412 | fails, naming the bloom pass |
| a flat 96° frame of 1920 × 1080 | 0.994 | 1.006 | round, but fails the criterion 28.6 px from its place |

So the base's bloom is round on a flat view, as the issue's formulas say, and those formulas make 1.41 of it. The flat 96°
frame reads the same to three decimals in the made-up table.

## At the base

Both tests fail, as BASE-FAILURE.txt records: the base refuses the camera, and it doesn't know the twin's name. No program
with a mapped lens has been seen by this suite, so its first test has not yet been seen to pass.

## Running it

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2757-redraft-ac3-b \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
```

It needs macOS and its Metal device; anywhere else it reports INCONCLUSIVE. It needs no ray queries.
