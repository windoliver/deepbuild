# Acceptance tests for #5512: a level perspective camera's lens shift on a nonsquare image

Written first, from issue #5512 (scope, four acceptance criteria, proof and oracle lines), the design sections it links
and base commit `b12478e071`, by a job that never saw an implementation; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5512, live; #5539 (the recipe names this issue says to use: the lens, sensor and radiant-watt recipes ship as
  `optics` 1.0.0), #433 (the lens and sensor recipe), #1494 (the comparison approach: the same observations from the
  reference and from the pack, the reference absent reads BLOCKED).
- `node scripts/design-section.mjs --issue 5512`: Pack (a document names `pack@version`; a published version never
  changes), Recipe, Camera `camera@1` (`shift: [f32, f32] = [0, 0]`, a fraction of the view; `fov` across the wider
  side), Camera `camera@1`: lens ("sensor offsets map onto the existing shift").
- At the base, for names and shapes only: `packs/blender-1.0.0/` (the previous recipe version, under its former name),
  `packs/godot-1.1.0` beside `godot-1.0.0`, `crates/deep-canvas/src/camera.rs` (`Projector::new`: the frame's centre
  moves by `shift × frame` px per axis, x right and y down), `crates/deep-canvas-scene3d/src/scene.rs` (`posed`,
  `Camera::project`, `Scene::boxes`: a `mark.point@1` row's box is centred on its projected point),
  `crates/deep-show/src/{main.rs,hub.rs,scene3d.rs,packs.rs,familiar.rs}` (`deep_show` with `include: ["pixels"]` draws
  a 3D revision on the GPU and replies with `snapshots[0].sha256` and the `visible` table; `expansions` rows name the
  pack each instance resolved through; scenario `planted` twins of a pack's manifest applied at install),
  `tests/acceptance/433/`, `2054/`, `3017/` (call shapes), `scripts/proof-change.mjs` (`criterionId`).

## Run them

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5512 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5512/tsconfig.json
```

Each file builds `deep-show` (`cargo build --locked --bin deep-show --no-default-features --features full`), runs
`deep-show run` and draws every frame on the Mac's Metal device; `rectangle.test.ts` also runs the reference. So the
folder runs alone (`lane.json`). Vitest and Node built-ins only; nothing imports another suite.

## The reference

The independent reference camera projection is the modeling tool whose words the pack carries, run headless:
`$DEEP_5512_REFERENCE` *(chosen)*, by default `/opt/homebrew/bin/blender`, with `reference.py`: one camera object per
frame with the same lens, sensor, sensor fit, shift, location and XYZ rotation, the scene's render resolution set to the
frame with square pixels at 100%, and each point through the tool's own `world_to_camera_view` (the camera's view
frame, with its sensor fit and shift), read as `(x × width, (1 − y) × height)` px from the top-left corner. The
script finds the tool's modules among those loaded rather than spelling their names, which the public text lane lists.
Version on this Mac: 5.3.0 (each run prints `reference_version` in its `PROOF #5512` lines). With the reference absent
or failing, the rectangle tests fail with `BLOCKED:`, never pass. Probed once at the base: for 1920 × 1080, HORIZONTAL,
shift (0, 0.1) it puts the point on the optical axis at (960.0, 732.0) px, the issue's value.

## The surface (every name here is this job's choice unless the issue names it)

1. **The next version** *(chosen)*: `packs/optics-1.1.0`, a new folder beside the previous version `packs/optics-1.0.0`
   (#5539's name for the base's lens recipe pack), `pack.json` with `"name": "optics"`, `"version": "1.1.0"`, installed
   as `{id: "deepbuild/optics", dir: "<repo>/packs/optics-1.1.0"}` and named by a document as `"deepbuild/optics@1.1.0"`.
   Its camera recipe keeps the kind `optics.camera@1` (the issue's name) and every input of the previous version, and adds
   `shift_x` and `shift_y` (the issue's names): optional numbers, default 0, measured as the reference measures them
   (fractions of the fitted dimension). A document pinned to `"deepbuild/optics@1.0.0"` resolves through the previous
   version. Both versions are installed in one scenario; each document names one.
2. **The refusal** *(chosen path)*: a rolled camera with a nonzero shift leaves an entry in the revision's `issues` or
   `notices` at `items/<instance>/params/rotation_euler` (the pose input that carries the roll), and the instance draws
   no derived item.
3. **The readings** (existing surfaces, nothing new): each frame is a `deep_show` of its own document with
   `include: ["issues", "pixels"]`, drawn at the document's `size`, the frame; the document's `camera` is the instance's derived camera,
   `shot.camera`; each landmark is a `mark.point@1` of 6 px at the point; a landmark's projection is the centre of its row
   `box` in the reply's `visible` table; a frame's hash is `snapshots[0].sha256`; the recipe version is the
   `expansions` row's `pack`. A point in the recipe's +Z-up frame `(x, y, z)` is drawn at `(x, z, −y)` in ours, the
   pack's own stated conversion.
4. **Scenario `planted` values** *(chosen)*, twins of `deepbuild/optics` version 1.1.0's camera recipe applied to its
   manifest at install, as `crates/deep-show/src/familiar.rs` applies #433's; 1.0.0 is never rewritten:

| Value | The wrong program | Criteria |
|---|---|---|
| `optics_fov_across_fitted_side` | `fov` is the angle the fitted sensor side spans, 2·atan(side ÷ (2·lens)), never widened to the frame's wider side (`sensor_width` for AUTO and HORIZONTAL, `sensor_height` for VERTICAL); everything else as shipped | AC1 |
| `optics_shift_y_by_height` | `shift_y` is measured against the image height, not the fitted dimension (0.1 moves a 1920 × 1080 frame's point 108 px, not 192 px); `shift_x` as shipped | AC2, AC4 |
| `optics_shift_sign_reversed` | both shifts move the frame the other way; everything else as shipped | AC2, AC3, AC4 |
| `optics_rolled_shift_drawn` | a rolled camera with a nonzero shift is accepted with no issue and drawn with its shift as an unrolled camera's; everything else as shipped | AC4 |

## The reference cameras (AC1)

`fixtures/reference-cameras.json`: four cameras through the previous version, recorded at the base by `deep-show run`
with the base's pack (its former name, #5539's migration applied, version and inputs unchanged): `default_view` (the
modeling tool's default scene camera, 50 mm, AUTO, 1920 × 1080), `portrait_horizontal` (35 mm, HORIZONTAL fit on
1080 × 1920), `landscape_vertical` (85 mm, VERTICAL fit on 1920 × 1080) and `rolled` (50 mm, AUTO, a 10° roll), each
with four landmarks and a box. `expanded` is the derived `camera@1`'s params, `landmarks_px` each landmark's projection,
as the base drew them. The frame hashes are compared within one run, previous version against next, since a hash holds
on the machine and build that drew it.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId` of each criterion's text, from the live issue.

| Criterion | Tests |
|---|---|
| AC1 `#5512.067d36f4` | `unchanged.test.ts` (2). Each reference camera pinned to 1.0.0 expands to its recorded params within 1e-9 and projects its landmarks within 1e-6 px of the recorded ones; through 1.1.0 with the shifts unwritten and with `(0, 0)` it projects the same landmarks within 1e-6 px and draws a frame with the same hash as the pinned document. Twin: `optics_fov_across_fitted_side` fails naming `portrait_horizontal` and `landscape_vertical` |
| AC2 `#5512.abc5c043` | `axis.test.ts` (3). 1920 × 1080, HORIZONTAL: the point on the optical axis at (960, 732) px for (0, +0.1) and (960, 348) px for (0, −0.1), within 0.5 px. Twins: `optics_shift_y_by_height` fails and its landscape point lands 108 px below the centre; `optics_shift_sign_reversed` fails both cases |
| AC3 `#5512.b0063cf7` | `axis.test.ts` (2). 1080 × 1920, VERTICAL and AUTO: (348, 960) px for (+0.1, 0), (732, 960) px for (−0.1, 0); AUTO on 1920 × 1080 as AC2's values. Twin: `optics_shift_sign_reversed` fails every case |
| AC4 `#5512.d921b2c0` | `rectangle.test.ts` (5). Six level cameras (both orientations × AUTO, HORIZONTAL, VERTICAL, shifts (0.06, 0.1) and (−0.05, 0.08)): a facing rectangle's four corners within 0.5 px of the reference per axis, each upright's ends within 0.5 px in x. A 10° roll with shift (0.06, 0.1) refused at `rotation_euler`; the same roll unwritten and `(0, 0)` through 1.1.0 equals the pinned 1.0.0 camera within 1e-9, its landmarks within 1e-6 px and its frame hash. Twins: `optics_shift_y_by_height` and `optics_shift_sign_reversed` miss the reference; `optics_rolled_shift_drawn` fails naming `rotation_euler` |

Proof line: every run prints `PROOF #5512` lines with the recipe version (`expansions` row's `pack`), the frame, the
camera inputs, our coordinates and the expected or reference coordinates (with the reference's version).

## Readings where the issue leaves a choice

- "The point on the optical axis" is the point 12 m along a level camera's view (rotation (90°, 0, 0), looking along
  the recipe's +Y): our camera's projection of it, as the drawn frame's table reads it.
- "Both orientations" are 1920 × 1080 and 1080 × 1920, each under all three fits, so the reference judges the fitted
  dimension in every combination the scope names; the lens is 35 mm on the default 36 × 24 mm sensor.
- "A 10° camera roll" is `rotation_euler` (90°, 10°, 0): the turn about the level camera's view axis.
- "Retains its prior behavior" is the previous version's expansion of the same inputs, drawn in the same run.

## What the base does

At the base there is neither `packs/optics-1.0.0` nor `packs/optics-1.1.0` (the base names the previous version by its
former name), no `shift_x` or `shift_y` input, and none of the planted values is known to `deep-show`, which refuses an
unknown one. `BASE-FAILURE.txt` holds two runs of the suite, each 12 of 12 failing:

1. The base as it is: every test stops at its first check, the missing pack folders.
2. Supplementary, with the base's recipe copied for the run into both `optics` folders under #5539's names: the real
   tests fail at their own checks (each shifted frame refused with `unknown_field` at
   `items/shot/params/shift_x` and `shift_y`; no entry at `rotation_euler`), and the twins because `deep-show` refuses
   an unknown planted value. In that run every unwritten-shift frame through 1.1.0 matched the pinned 1.0.0 frame's
   camera, landmarks and hash, and every pinned frame matched `fixtures/reference-cameras.json`.

With `deep-show` already built, the suite took 11 s for run 1 and 30 s for run 2; a cold `cargo build` of `deep-show`
took 16 min before them.

## Not tested

Unsupported nonzero-shift combinations other than a roll; non-square pixels; `deep_kinds` describing the new inputs;
the scope's "no new core field, external runtime dependency or wide-lens work" (a review item); the previous version's
recipe bytes (its results are read instead).
