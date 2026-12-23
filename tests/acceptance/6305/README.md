# Acceptance tests for #6305: in a final, each sun lights from its own direction

Written blind from the issue, #178, #6284, the design sections the issue links and the base commit `2681fe4ec4`, before any implementation existed.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6305/ac1-ball-under-two-suns.test.ts
```

Run one file at a time, on macOS with ray queries. Each file builds `deep-gpu` with the test seam through `scripts/lease` and calls it as #6284's helpers do. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE. `ac3-same-as-base.test.ts` also exports the merge base into `target/acceptance-6304-base/<commit>` and builds it there. #6304's suite uses the same folder.

## What each file proves

AC1 and AC2 read the scene-referred `linear` target of a look with no tone map and an exposure of scale 1. The sky is black, the suns have no angle and a final has 64 samples a pixel. In both scenes `first_sun` is the key sun by every rule: it is as strong as `second_sun`, both have `shadow: true`, and it has the lesser id and comes first in the document.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#6305.9b51e12e` | `ac1-ball-under-two-suns` | The mean of a 48 × 48 px frame that a white matte ball fills, under suns of π lx, so a point's radiance is the cosine between its normal and the sun. The suns are white, so one channel tells all three. In f64 the mean is 0.7008 under `first_sun`, 0.3887 under `second_sun` and 1.0895 under both, and twice the first is 1.4016, 29% over. A lone convex ball under a black sky bounces no light. A path picks one of the two suns at random, which puts a standard error of 0.13% on the mean. Only where the pair is off is the ball drawn under `first_sun` alone: what the pair adds to that is the second sun's light, and the failure names the sun whose light is off. |
| AC2 `#6305.796ed1f4` | `ac2-post-between-two-suns` | The floor on both sides of a post, 0.8 m from its axis, seen from straight above in a final. The sun on the right is red and the one on the left is green, so a channel is a sun. Both stand 45° up, so the post's shadow is 2 m long and 0.3 m wide, and the 12.5 cm block that is read lies inside it. The open floor holds albedo × sin 45° = 0.495 of each sun and the shadow none: the post is black and the floor flat, so nothing bounces. A side under half of 0.495 is dark. The block's standard error is 0.014 in red and 0.004 in green. |
| AC3 `#6305.3d35a1b5` | `ac3-same-as-base` | The frame hashes of two finals by this build and by the merge base's own: AC1's ball under `first_sun` alone, and #6284's stage with a diffuse floor, metal, coat and sheen under one sun and a sky. The issue names no planted final here, so the test uses one the base has. |

## Assumed surfaces

The issue asks for one planted final and doesn't name it. It is `deep-gpu run --planted <name>`:

- `final_lights_every_sun_from_the_first`: in a final, every sun's light and shadow come from the key sun's direction, as at the base.

The rest is the base's own: `view3d` calls, `receipt.final.frame_hashes` and the planted `final_light_1ev_bright`.

## What never ran

No test in this folder ever ran, at the base or anywhere else.

Checked without the test runner:

- `tsc -p tests/acceptance/6305/tsconfig.json` is clean, and `alone-lint`, `repo-rules` and `public-text` name no file of this suite.
- The numbers above come from f64 arithmetic.
- A probe script wrote the same scenes as documents of its own and gave them to a `deep-gpu` built from the base's code. It accepts them all. It reads the ball at 0.701 and 0.389 under each sun alone in both frames, and at 1.089 in real time and 1.402 in a final under both. In a final each sun alone drops the post's shadow on the side away from it, and the two together drop both on the left. The two hashes of AC3 repeat from run to run and change under `final_light_1ev_bright`.

Expected at the base: the first tests of AC1 and AC2 fail, naming `second_sun`, and their second tests fail on an unknown planted name. AC3 passes.
