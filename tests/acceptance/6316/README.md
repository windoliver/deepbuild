# Acceptance tests for #6316: a softbox lights every shiny part right in the real-time frame

Written blind from the issue, #6306, the design sections the issue links and the base commit `77230de7ec`, before any implementation was seen.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6316/ac1-steel-under-four-lamps.test.ts
```

Run one file at a time, on macOS with ray queries. Each file builds `deep-gpu` with the test seam through `scripts/lease` and calls it as #2773's helpers do. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE. `ac5-gpu-time.test.ts` also exports the merge base with `origin/main` into `target/acceptance-6316-base/<commit>` and builds it there.

## What each file proves

AC1 to AC4 read the scene-referred `linear` target of a look with no tone map and an exposure of scale 1. The scene is the issue's evidence: one ball of radius 1 m under one light and a black sky, seen straight on 2.2 m wide in 128 × 128 px, with the issue's parts and lamps. A lamp stands between the camera and the ball and hides nothing, because an area light draws nothing itself. The reading is the mean of the whole picture, in the real-time frame and in a final at 256 samples. A lone convex ball under a black sky bounces no light, so the two means compare. `match` is wide open, because at the base most of these parts are too far off for a final to be drawn at all.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#6316.6526cb5f` | `ac1-steel-under-four-lamps` | Steel under the 1 × 1 m, the 4 × 4 m and the 2 × 2 m lamp and the 1 m disk, the mean of the three channels, within 6%. The issue gives main's program 0.84, 0.11, 0.02 and 0.86 of the final, so the planted one is at least 14% off under every lamp. |
| AC2 `#6316.e81e772f` | `ac2-coats-on-red-paint` | The three coats under the 1 × 1 m lamp, each channel within 5%. The lamp's mirror image in the 0.03 coat is 8 px wide. It is read in blue, where the paint adds least: its peak is the brightest pixel, and its edges are where the middle row and the middle column fall to half the peak, going out from the middle and interpolated between two pixels. A real-time frame shades a pixel at its center and a final over its area. A final nine times finer, read at the pixels' centers, stands for a right frame: 0.998, 0.987 and 0.986 of the final's means on the 0.03 coat, a peak 5% over with the noise of its 64 samples, and edges at most 0.13 px away. The planted program is named on the two smooth coats, whose readings the issue gives (31 to 249 and 2.4 to 13 times too bright), and on the peak. |
| AC3 `#6316.8b6b83da` | `ac3-film-and-sheen` | Filmed steel and the cloth under the 1 × 1 m lamp, each channel within 5%. By the film's own formula in f64 this steel without its film reflects 12% to 20% more red at the angles of the highlight, so leaving the film out fails in red. A final of the cloth without its sheen has 0.24 of its light. |
| AC4 `#6316.9d587f31` | `ac4-brushed-and-small-lights` | Brushed steel under the four lamps, the mean of the three channels, within 6%. Then all nine parts of the issue's table and criteria under the sun, the point light and the spot, each channel within 5%. The coats of roughness 0.03 and 0.1 are seen 32 r² m wide, which makes a pixel a fifth of the highlight (about 1.3 r² m wide at half its height). No planted program: the wrong program is main's own, run at the base commit. |
| AC5 `#6316.6bca4472` | `ac5-gpu-time` | A hall whose floor and wall, both of steel under the 0.1 coat, fill 1,920 × 1,080 px under one 1 × 1 m lamp. `gpu_ms` is the whole frame's GPU time, the middle of the last 30 of 40 frames, in five pairs with the merge base that swap which goes first. The middle ratio is at most 2, judged with the machine's idle cores as in #2773, and printed with the load. The camera pans, because a still scene is drawn once and its other frames read 0. The document turns traced rays off, because their pass would be most of the frame. |
| AC6 `#6316.939cf9f9` | `ac6-taste` | Six pictures written to `docs/evidence/6316/`: the steel, the paint under the 0.03 coat, the filmed steel and the cloth in a row, with the 1 × 1 m lamp in front of the first, between the middle two and in front of the last, in real time and as a final. In a final the balls also mirror one another, which a real-time frame without traced rays doesn't show. `TASTE.json` beside this file records the call: `{issue: 6316, criterion: "#6316.939cf9f9", verdict: "looks_right" or "looks_wrong", who, when, screenshots: {<name>: <sha256>}}`. Without it, or with other pictures' hashes, the test reads INCONCLUSIVE. |

The sun has an `angle` of 0.53°, the field's default. A final takes a coat as a perfect mirror when its roughness squared is 0.001 or less, so a sun with no angle leaves no highlight on the 0.03 coat there: at the base that final reads 0.20 in green and the real-time frame 37.8. With 0.53° the final reads 38.3.

Noise: two finals of one ball under a lamp at 256 samples with other seeds differ by at most 0.1% in the mean, and the 0.03 coat's close view moves by 0.3% from 64 to 256 samples.

## Assumed surfaces

The issue names both planted programs. Each is `deep-gpu run --planted <name>`, and neither touches a final:

- `softbox_from_its_nearest_point`: in the real-time frame an area light shades a part from one point of the lamp with one widened lobe, as main does at the base.
- `softbox_lights_the_base_alone`: in the real-time frame the thin film and the sheen are left out under an area light, and the rest is shaded right.

One behavior: a thin film on a metal is drawn, in the real-time frame and in a final. At the base neither draws it, so filmed steel reads as plain steel in both. AC3's first test can't see a film that both leave out. Its second can, because the planted program must then fail on the filmed steel.

The rest is the base's own: `view3d` calls with `export`, `timings` and `capture`, `frames[].gpu_ms`, `light.area@1`, `light.sun@1`, `light.point@1` and `light.spot@1`, `light_policy.rays: off`, and the fields `coat`, `coat_roughness`, `iridescence`, `sheen` and `anisotropy` of a material.

## What never ran

No test in this folder ever ran, at the base or anywhere else. Nothing was built, the merge base included. The base refuses both planted names with `bad_input`, so no planted reading was seen.

Checked without the test runner:

- `tsc` on the folder's `tsconfig.json` is clean, with the packages of another checkout at the versions `package.json` pins. `alone-lint`, `repo-rules`, `wait-ratchet` and `public-text` name no file of this suite. `comment-ratchet` needs installed packages and didn't run.
- Probe scripts wrote the same scenes as documents of their own and gave them to a `deep-gpu` built from main's code one merge before the base. It accepts them all, and reads the issue's table: steel 0.838, 0.114, 0.022 and 0.861 of a final under the four lamps, the 0.03 coat 31, 221 and 249, the 0.1 coat 2.4, 11 and 13, filmed steel 0.838 and the cloth 0.221. It reads the 0.3 coat at 1.02, 1.14 and 1.16.
- Criterion 4 on that program: brushed steel reads 1.000, 1.007, 0.947 and 0.999 under the four lamps. The cloth reads 0.73 under the sun and 0.69 under the point light and the spot. Every other part is within 1.5% under all three.
- Criterion 5 on that program, against itself at a 1-minute load of 107: five pairs read 0.64 to 1.17, with 0.82 in the middle, at 4 to 7 ms a frame.
- The six pictures of criterion 6 were drawn with it and looked at: all four balls and their highlights are in view.

Expected at the base: the first tests of AC1, AC2 and AC3 fail by their readings, and their second tests on an unknown planted name. AC4 fails and names the dark cloth with sheen alone. AC5 compares the base with itself. AC6 reads INCONCLUSIVE until a call is recorded.
