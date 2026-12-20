# Blind redraft a of #475's AC7, AC9 and AC11 tests

A fresh draft of the tests for three criteria of issue #475 (ray-traced light), written blind: from the issue, the
design sections it links, the base commit `2f549b7ecb` ("Merge pull request #5978") and the first draft of the
issue's tests in `tests/acceptance/475/` (commit `fc90b9d43d`), which this folder reuses and never edits. No other
branch or worktree was read. AC7's three parts, AC9's first two and AC11 are drafted here; AC9's report part stays with
the first draft's `ac9-pane-candidates.test.ts`.

## What was read

- Issue #475 (`gh issue view 475`): its Scope, Fields and criteria AC7 `#475.732f1610`, AC9 `#475.c12b387e` and AC11
  `#475.796c19c5`.
- Its design sections (`node scripts/design-section.mjs --issue 475`), for how rays honor `discard_if` (the candidate
  test runs the steps that feed it when they read no View step), how a `colored` part's candidate multiplies its
  transmittance into the shadow ray, and when a light keeps its map with rays on and the receipt names it.
- The first draft's `README.md`, `helpers.ts`, `fixtures.ts`, `meshes.ts`, `reference.ts`, `twins.json`,
  `arm.ts`, `ac7-discards.test.ts`, `ac9-pane-candidates.test.ts` and `ac11-taste.test.ts`. Their surfaces are kept: `deep-gpu run` with
  `--ray-verdicts` (the hardware class's yes) and `--planted`, the `view3d` call, the call field `rays: 'off'`,
  `receipt.light` (`rays | without_history`), `receipt.maps_kept` rows `{light, item, reason}` with the reason
  `discard_if_reads_view`, and the planted names `candidate_ignores_discard` and `candidate_applied_twice`.
- At the base, for what the fixtures can carry: the two `mesh.asset@1` arms in
  `crates/deep-canvas-scene3d/src/scene.rs` (lines 1655 and 1756), `asset_scene` and `asset_mesh` in
  `crates/deep-canvas-scene3d/src/scene/scattered.rs`, `light::material` and `material_op` in
  `crates/deep-canvas-scene3d/src/light.rs`, the operator's shadow pipeline in `crates/deep-scene3d-render/src/op.rs`
  (line 612), the colored pass in `crates/deep-scene3d-render/src/colored.rs`, and `tests/acceptance/446/` and
  `448/` for the operator and colored-shadow patterns.

## Run them

```sh
npm ci --offline --ignore-scripts --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/475-redraft-a \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/475-redraft-a/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease` (the first draft's `useGpu`). Every test needs
macOS's Metal device and reads `INCONCLUSIVE` elsewhere; on an adapter that grants no ray queries it reads `BLOCKED`.
`lane.json` runs the folder alone: every file draws on the GPU.

## Criteria to tests

| AC | File | Test | Fails on |
|---|---|---|---|
| 7 | `ac7-discards.test.ts` | Under a sun straight down, a 1 m plate 1 m above the floor whose operator discards where fract(4 × u) < 0.5, drawn with rays and with `rays: 'off'`: on three rows (y = −0.25, 0, 0.25) each of the four stripe centres (x = −0.3125, −0.0625, 0.1875, 0.4375) takes at most 1% of the full sun, each of the three gap centres (x = −0.1875, 0.0625, 0.3125) the full sun within 1%, each row shows exactly four dark runs 0.125 m wide within 0.01 m, and every point and the open floor read with rays within 1% of the full sun of the frame with rays off | a solid shadow, missing stripes, a frame unlike today's light |
| 7 | `ac7-discards.test.ts` | A second plate whose operator discards by `screen_uv`: with rays on, `receipt.maps_kept` holds `{light: "sun", item: "screen_plate", reason: "discard_if_reads_view"}` | a light that drops its map for that plate, or a receipt without the row |
| 7 | `ac7-discards.test.ts` | The planted `candidate_ignores_discard`: the stripe check fails, naming each of the nine gap centres as taking too little sun (a solid shadow) | — |
| 9 | `ac9-pane-candidates.test.ts` | A 1 m pane of transmittance 0.5 made of 10,000 triangles (a 100 × 50 grid) 1 m above the floor; 500 × 200 px, one sample, one shadow ray a pixel: the mean over the 100,000 pixels of the floor under the pane divided by the same pixel drawn with no pane is 0.5 within 1% | a candidate applied twice or skipped |
| 9 | `ac9-pane-candidates.test.ts` | The planted `candidate_applied_twice` reads 0.25 within 10% and fails the 0.5-within-1% check | — |
| 11 | `ac11-taste.test.ts` | Draws, with rays on, the four stills and the recording below from the renderer's final targets, writes them byte for byte into `docs/evidence/475-redraft-a/` and prints each SHA-256; reads `TASTE.json` here: missing, INCONCLUSIVE; made on other pictures than this run's, INCONCLUSIVE; `looks_wrong`, fails; `looks_right` on exactly these, passes | a run that passes with no recorded call, or with one made on other pictures |

The tests import `../475/helpers.ts` (the run, the ray check, the targets), `../475/reference.ts` (the orthographic
pixel mapping) and `../475/meshes.ts` (`gridGlb`); the taste test also imports `../475/fixtures.ts` (the rect light and
the box foot), `../475/arm.ts` (the arm raising) and `../419/helpers.ts` (`encodeApng`). `fixtures.ts` builds the
plate and pane documents.

## The taste call

`ac11-taste.test.ts` draws, all with rays on and the hardware class's verdict planted, in one `deep-gpu run`:

| Picture | What it shows | Drawn from |
|---|---|---|
| `rect-penumbra.png` | the 0.3 × 0.3 m rect light 2 m above the 0.3 m box: the black box top from straight above, 1.2 m wide, and the penumbra ring the light's size makes on the floor around it | the first draft's `rectDoc`, 256 samples |
| `ao-foot.png` | the 1 m cube on the floor under a white sky, seen from in front and above, with the occlusion where its front face meets the floor | the first draft's `aoDoc`, 256 samples, ao on |
| `arm-shadow.png` | the figure at 0.5 s, its arm raised 75°, and the arm's shadow on the floor beside its feet | frame 10 of the recording |
| `discard-stripes.png` | the floor under this folder's striped plate from below it: the four stripes | `stripedPlateDoc`, 16 samples |
| `arm-raise.apng` | the arm raising over 1 s, 20 frames at 20 fps | the first draft's `raisingArm`, 16 samples |

The cameras for the box foot and the figure are this draft's: the first draft's top-down view of the foot shows one
flat grey in today's light, and its view of the figure cuts the raised arm off at the frame's top. The pictures go on
`refs/evidence/475` with `node scripts/evidence-media.mjs push 475 <file>…`, never into main's tree
(`docs/evidence/**/*.png` and `*.apng` are ignored). The owner's call goes in `TASTE.json` in this folder:
`{"issue": 475, "criterion": "#475.796c19c5", "verdict": "looks_right" | "looks_wrong", "who", "when",
"screenshots": {<name>: <sha256>, … all five}}`. The test checks the record's fields and that every name maps to this
run's SHA-256; it can't check that the pictures were attached to the PR or shown in the session, nor that no other
test reads a picture (none of this folder's do).

## The fixtures, and what the base shows

The base fact: a `mesh.asset@1` placed with `params.node.scene` draws its file's own materials (`asset_scene`), so an
item-level `material` with its `op` or its transmission doesn't reach it; one placed without `node.scene`, whose file
declares no materials, draws with the item's `material` (the later arm, `scene.rs` line 1756). The first draft's
plates and pane carry `node: {scene: 0}`. Here they don't: both are `gridGlb` files, which declare no materials, placed
by `sha256` alone, with the item's `material`.

Today's light at the base, drawn without `--ray-verdicts` and without `light_policy` (`BASE-FAILURE.txt`, part 3):

- **The plate's operator stripes today's shadow.** With this folder's plate, on all three rows: the stripe centres
  read 0.0000 of the open floor, the gap centres 1.0000, and the dark runs are 0.1225, 0.125, 0.125 and 0.125 m wide
  (2.5 mm pixels). Placed with `node.scene`, as the first draft does, the same plate casts one solid shadow (one dark run
  0.9975 m wide, every gap centre 0.0000).
- **The operator needs a bound on u.** The base's operator check refuses `uv0`'s u times 4 (`operator_compile`: `mul@1`
  "can produce a NaN or an infinity (overflow)" over u's unbounded range), so `fixtures.ts` clamps u to [0, 1] first,
  which leaves the stripes where they were. Unbounded, the one-plate document drew without a refusal and cast a solid
  shadow, while the two-plate document was refused; see Follow-ups.
- **The two-plate document draws** in today's light with the `screen_uv` plate beside it, and the uv plate's stripes
  are unchanged.
- **Today's light can't show the pane's transmittance on any 10,000-triangle part.** This folder's pane reads 1.00000
  at every one of the 100,000 pixels: the item's glass material reaches the part (it writes nothing into the opaque
  map, where the `node.scene` form reads 0.00000), but the colored pass draws no tint for it. A `plate@1` with a
  100 × 50 grid reads 1.00000 too, and so do a `plate@1` and a `mesh.asset@1` of two triangles; a `mark.box@1` pane of
  the same glass reads 0.50000. So at the base `shadow: colored` tints the map only for marks. Parts are flagged for
  the colored pass by `colors` in `crates/deep-scene3d-render/src/colored.rs` (line 107, filled into
  `batch.clear_colored` at `crates/deep-scene3d-render/src/lib.rs` line 5149) and drawn by `colored_draws` (line 357 of
  `colored.rs`); which step there drops a built mesh was not pinned down. AC9 compares rays with 0.5, not with today's
  light, so its tests stand; but nothing at the base shows this pane's transmittance as a shadow.
- **The taste pictures draw in today's light** (`BASE-FAILURE.txt`, part 5), judged by eye: the stripes show four dark
  bars; the figure stands whole in every frame looked at (0, 10, 19), its arm's shadow a bar on the floor that moves as
  the arm rises; the box foot shows the front face and a soft darkening where it meets the floor; the rect light's box
  shows only a thin grey rim, where the light's 0.3 m size should make a penumbra ring reaching about 0.08 m past the
  box's edge (the line from the light's far edge over the box's top edge meets the floor 0.38 m from the centre), which
  is what rays are to draw.

## Readings where the criterion leaves a choice

- **"The full sun"** is the floor's own reading in the same frame at (0.75, 0), beyond the plate's shadow, a 9 × 9 px
  mean, so no unit of the linear target is assumed. **"No direct sun"** is at most 1% of it, the criterion's one
  tolerance; the dark sky adds nothing.
- **"Matching the same frame with rays off"** is each stripe centre, gap centre and the open floor within 1% of the full
  sun between the two frames, 3 × 3 px means.
- **"Four shadow stripes 0.125 m wide"**: the runs of pixels under half the full sun along each row between x = −0.6 and
  0.6, exactly four, each 0.125 m within 0.01 m. The sun's disk softens each edge alike, so the half-sun width is the
  stripe's.
- **"Naming the point"**: a failure names the point as `x=<m>, y=<m>`; the twin's check wants each gap centre named.
- **"Mean transmittance"** is the mean, over the 100,000 pixels, of the floor under the pane divided by the same pixel
  with no pane, both drawn with rays; one sample and `per_sample.shadow: 1`, so one shadow ray a pixel.
- **"About 0.25"** is 0.25 within 10% (0.225 to 0.275): a candidate applied twice multiplies 0.5 in twice.

## Not covered here

AC9's report on the M1 and the M3 (the first draft's test stands). The other reasons a light keeps its map (caster
sets past the mask, a per-instance deform, a vertex offset or waves, an implicit derivative, `shadow_filter`).

## Follow-ups seen at the base

- A material operator the operator check refuses, on a caster outside the camera's view, cast a solid shadow with no
  refusal in a one-plate document, while the same operator in a two-plate document was refused `operator_compile`
  (`BASE-FAILURE.txt`, 3a).
- `shadow: colored` tints the shadow map for a `mark.box@1` but for no `mesh.asset@1` or `plate@1`, so with rays off a
  colored mesh or builder part casts no shadow at all (3b, 3c).
