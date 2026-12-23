# Acceptance tests for #6306: brushed metal keeps its light in the real-time frame

Written blind from the issue, #6284, #428, the design section the issue links and the base commit `3456036ef7`, before any implementation existed.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6306/ac1-balls-under-24-suns.test.ts
```

Run one file at a time, on macOS with ray queries. Each file builds `deep-gpu` with the test seam through `scripts/lease` and calls it as #6284's helpers do. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE. `ac3-same-as-base.test.ts` also exports the merge base into `target/acceptance-6306-base/<commit>` and builds it there.

## What each file proves

AC1 and AC2 read the scene-referred `linear` target of a look with no tone map and an exposure of scale 1. A white metal ball of radius 1 fills the 96 × 96 px frame, seen straight on 1.4 m wide under a black sky, and the reading is the mean of the whole frame. The balls and the suns are the issue's own: roughness 0.25 without anisotropy, and 0.1 with 0.85, 0.25 with 0.85 and 0.4 with 0.9, each turned 30°. The metal and the suns are white, so one channel tells all three.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#6306.8e5cb498` | `ac1-balls-under-24-suns` | The four balls in real time under 24 suns of 4π ÷ 24 lx. The suns stand as in the issue's evidence: 24 are few for a small highlight, and turned as a whole by steps of 15° they move the round ball itself between 0.91 and 1.10 in f64. Here it reads 0.982. With the design's rule for a stretched highlight's gain the brushed balls read 0.979, 0.990 and 1.004, from 0.2% under to 2.3% over the round one, and with each lobe's own albedo in f64 0.995, 1.003 and 1.006, at most 2.5% over. Read as if the highlight were round, the table gives the issue's 0.687, 0.686 and 0.654, 30% to 33% under. |
| AC2 `#6306.3162ad65` | `ac2-ball-under-one-sun` | The ball of roughness 0.25 and anisotropy 0.85 in both frames, under one sun of π lx straight behind the camera. A lone convex ball under a black sky bounces no light, so the two means compare. The closed form of the lobe in f64 gives 0.604 with the design's rule, 0.611 with the lobe's own albedo and 0.419 with the table read as if the highlight were round, 31% under. The sun has no angle, so only where in a pixel a path starts is random: the mean of a final at 64 samples is the same to five digits at four seeds. `match` is wide open, because at the base this ball is 0.43 EV off and a final is refused past 0.33. |
| AC3 `#6306.27989016` | `ac3-same-as-base` | The hashes of the `linear` and `final` targets of two real-time frames, by this build and by the merge base's own: AC1's round ball, and #6284's stage with a diffuse floor, metal, coat and sheen under a sun and a sky. The issue names no planted program here, so the test uses one the base has. |

## Assumed surfaces

The issue asks for one planted program and doesn't name it. It is `deep-gpu run --planted <name>`:

- `compensates_stretched_as_round`: in the real-time frame, the light a stretched highlight gets back on direct light is read from the table at the part's own roughness and n·v, as if the highlight were round and as at the base. The highlight keeps its shape, and a final is not touched.

AC2 names no planted program and uses the same one. The rest is the base's own: `view3d` calls with `anisotropy: {strength, rotation}` on a material, each frame's `linear` and `final` hashes, and the planted `compensates_environment_only`.

## What never ran

No test in this folder ever ran, at the base or anywhere else. The merge base was not built, so AC3's first test is unproven.

Checked without the test runner:

- `tsc -p tests/acceptance/6306/tsconfig.json` is clean, and `alone-lint`, `repo-rules` and `public-text` name no file of this suite.
- The numbers above come from f64 arithmetic. The closed form is within 0.3% of the base's own means for all four balls, and the 24 suns' readings with a right gain are the base's frames with only the gain changed.
- A probe script wrote the same scenes as documents of its own and gave them to a `deep-gpu` built from the base's code. It accepts them all. It reads the four balls at 0.9817, 0.6873, 0.6863 and 0.6540, and the ball under one sun at 0.420 in real time and 0.603 in a final. The hashes of AC3's two frames repeat from run to run and both change under `compensates_environment_only`.

Expected at the base: the first tests of AC1 and AC2 fail, naming the brushed balls, and their second tests fail on an unknown planted name. AC3 passes.

The issue also reads the balls under an even white sky. No criterion asks for that reading, so no test takes it.
