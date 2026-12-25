# Acceptance tests for #2773: a material at a ray's hit

Written blind from the issue, the design sections it links and the base commit `658b8cd641`, before any implementation existed.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/2773/ac1-checker-wall.test.ts
```

Run one file at a time, on macOS with ray queries. Each file builds `deep-gpu` with the test seam through `scripts/lease` and passes `--ray-verdicts` a file that says this Mac's hardware rays are proven, as #178's suite does. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE. `ac9-frame-time.test.ts` also exports the merge base into `target/acceptance-2773-base/<commit>` and builds it there in release.

## What each file proves

Every frame is drawn by a look with no tone map, an exposure of scale 1 and one sample at the pixel's center, and read from the scene-referred `linear` target. A pixel's angle is 1 / focal length in pixels, so its footprint at a path length of d meters is d / focal.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#2773.e8b11fe3` | `ac1-checker-wall` | The wall is unlit, so a hit adds its map's color and no light or noise. A 4,096 px map over 8 m at 20 m and a focal length of 400 px puts 25.6 texels in a pixel: level 4.7. Level 0 is the checker, every other level its mean, stored as sRGB 188 = 0.503, 0.6% over 0.5. Read at level 0, a bilinear checker has a deviation of 1/6 a sample, 4.2% of the mean at 64 samples, so about six pixels in ten are over 2%. |
| AC2 `#2773.ce279914` | `ac2-level-by-distance` | A 1,024 px map over 8 m at a focal length of 256 px asks for level log2(d / 2): 1.32, 2.39, 3.17, 4.32 and 5.13 at 5, 10.5, 18, 40 and 70 m. Level l is stored as red (l + 1) / 12 and green 1 less that, so red over their sum gives the level whatever the mirror reflects. The mirror stands 1 m before the panel, so a footprint that starts again there is 3.9 mm, half a texel: level 0. Read in finals, directly and in the mirror, and in a real-time frame's traced reflection. |
| AC3 `#2773.844e8e58` | `ac3-grid-lines` | Each line falls from 1 to 0 over one `fwidth` on both sides, so its ink across is one `fwidth`: 1 px in the real-time frame. In a final it is 1 to 1.41 px, by how the surface's two directions lie. With a derivative of 0 the operator's floor of 4 mm leaves 0.13, 0.06 and 0.03 px at 12, 24 and 48 m. |
| AC4 `#2773.8d590aac` | `ac4-rim-in-mirror` | The mirror turns the view by 90° toward a ball 2 m away. The rim is 1 less the cosine between the normal and the way to the eye: 0 where the ball faces the mirror, 0.56 at 0.9 of its radius, held within 0.1 at five points of the closed form. With the camera's own direction the point that faces the mirror reads 0.65. |
| AC5 `#2773.d8a048b8` | `ac5-view-discard` | The camera looks down from under the caster, so only its shadow is in the frame. The holes are 32 px squares whose edges lie on pixel edges, the sun has no size and the caster is black, so a right final's mask is the real-time one's. The refusal is held to a `code`, no frames, no frame file and the part's name; no refusal code is assumed. |
| AC6 `#2773.56827645` | `ac6-shadow-filter` | The filter is 0.6 + 0.4 sin x sin y with a wave each half meter, so the 64 blocks average 0.44 or 0.76 of the tint. The pane hangs 5 m up: it covers about 1.8% of what a floor point sees and sends back under a fifth of that, so the light a final adds is about 0.3%. A final without the filter is 31% to 128% over. |
| AC7 `#2773.222bb653` | `ac7-depth-offset` | One decal, turned 1°, crosses the wall, so half of it is behind. An offset of 2 cm that was honored would bring all of it forward. A decal really moved by 2 cm must hash differently. The receipt is held to naming the part somewhere the same decal's receipt without an offset doesn't. |
| AC8 `#2773.6f260d13` | `ac8-batches` | A floor with AC2's map runs away from the camera to a brushed metal wall that reflects it, so footprints differ from pixel to pixel and after a rough bounce. |
| AC9 `#2773.df6214ea` | `ac9-hit-estimate`, `ac9-frame-time` | The check's estimate for AC3's operator at a hit is over its estimate at a pixel and at most three times it. AC1's wall at 1,024 × 1,024: (9 frames less 1 frame) / 8 for each build, five pairs in turn, the middle ratio at most 1.1, judged with the machine's idle cores. |
| AC10 `#2773.69c687be` | `ac10-taste` | Six pictures written to `docs/evidence/2773/`. `TASTE.json` beside this file records the call: `{issue: 2773, criterion: "#2773.69c687be", verdict: "looks_right" or "looks_wrong", who, when, screenshots: {<name>: <sha256>}}`. Without it, or with other pictures' hashes, the test reads INCONCLUSIVE. |

AC5, AC7 and AC9 name no planted program in the issue. Their wrong programs are in the tests: a caster with no holes, a decal that is really moved, and a frame 11% longer.

## Assumed surfaces

The issue asks for planted programs and names none. Each is `deep-gpu run --planted <name>`:

- `final_reads_level_0`: a final reads every map at level 0, whatever the hit's footprint.
- `footprint_restarts_at_mirror`: after a bounce the footprint is taken from the length of the last leg alone.
- `final_derivatives_zero`: in a final `fwidth`, `ddx` and `ddy` give 0.
- `final_view_from_camera`: in a final a View step reads the camera's own position and direction at every hit, not the way the path arrived.
- `final_drops_shadow_filter`: in a final a colored caster tints the light and its `shadow_filter` is not run.
- `footprint_from_neighbor_pixel`: a hit's footprint is taken from the last hit a neighboring pixel made, which depends on how the samples are batched.

Other names the issue doesn't give:

- `estimate_hit_ns` in the reply to `check_operator`: the check's estimate of the operator's cost at a ray's hit, in ns, beside `estimate_ns`.
- `depth_max` on the operator, in meters, beside its `outputs`, where `offset_max` stands. The design names the limit and not its place.
- `camera@1 {of: 'position'}` at a hit gives a point on the way the path arrived, at any distance over 1 cm: AC4's operator divides by the distance.

The rest is the base's own: the `view3d` call's `export` fields, `receipt.final.frame_hashes`, `light_policy` and `check_operator`, as #178, #475, #476 and #483 use them.

## What ran, and what that leaves unproven

The suite was never run, at the base or anywhere else. The base's `deep-gpu` got its build grant after six minutes, was still compiling 42 minutes later at a 1-minute load over 200, and was stopped, so the one planned probe (every fixture document through a real-time call and a final) never ran.

Checked without the renderer:

- `tsc -p tests/acceptance/2773/tsconfig.json` is clean, and `alone-lint`, `wait-ratchet`, `repo-rules` and `public-text` name no file of this suite.
- The KTX2 writer gives the same bytes as #423's accepted one for a map of one color, and the checker block decodes by the pinned transcoder's own tables to 0 and 255 in turn.
- AC3's width reads 1.000 px on a drawn grid of one-pixel lines, 1.413 px with both directions turned and 0.128, 0.062 and 0.030 px with no derivative. AC4's five points come to 0, 0.564, 0.564, 0.564 and 0.564.

Unproven until the first run on a build:

- that the renderer accepts each document. A refusal of the real-time call by anything but AC7's `depth_offset` is a fault of the fixture and comes back to this job;
- that the real-time frames read what the table says: AC3's 1 px lines, AC5's holes and AC6's pattern;
- that each test fails at the base. By the base's source a final reads one constant a material field, runs no operator and lets no light through a colored pane, so AC1 to AC6 should fail by the pixels they read, AC5's refusal because nothing refuses, AC7 on an output the check doesn't know, AC9's estimate on a missing field and each twin on an unknown planted name. AC8's first test and AC9's frame time should not fail there: a base final has no footprint to get wrong and is its own merge base. AC10 reads INCONCLUSIVE until a call is recorded.
