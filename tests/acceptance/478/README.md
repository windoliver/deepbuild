# Acceptance tests for #478: Volumes — froxel fog, fog and cloud volumes, and today's mist as their fallback

Written first, blind, from issue #478 (its Scope, Fields, nine acceptance criteria and Proof line), the design sections
it links (`node scripts/design-section.mjs --issue 478`: Volumes; Sky `sky@1`: height fog; Sky `sky@1`: light shafts;
Volume `volume@1`), its oracle page and base commit `a7d2b6384`, by a job that never saw an implementation of #478, any
other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The oracle page: upstream render tests for criteria 1–3 (the upstream reference's volume scenes, absorbing and
  scattering, and its lights-in-volume scenes), each against stored references the upstream engine drew. They can't be
  fed our output, so none is ported: their properties are held on our own output against this suite's CPU references —
  Beer–Lambert transmittance and single-scattering in-scatter through a fog box (`fogBoxReference` in `helpers.ts`), a
  spot light's cone in fog with a wall's shadow (`classify` in `ac2-hall-spot.test.ts`), and exp(−τ) through a cloud slab.
- At the base: `crates/deep-gpu-layer` (`main.rs`'s planted table, `view3d/parse.rs`'s call fields and targets),
  `crates/deep-canvas-scene3d` (`sky.rs`: fog, `fog_curve`, `fog_height`, `shafts`, and the refusal of `fog: background`
  under `froxels`, at `items/<sky>/params/fog`; `scene.rs`: `puff@1`, `group@1`, a light shining along its local −Z;
  `probe.rs`: figures and data views refusing probes), `crates/deep-canvas/src/budget.rs` (the budget classes),
  `crates/deep-gpu/src/meter.rs` (the ladder's rungs), `scripts/benchmark.mjs` (the reference Macs), and the suites
  `447` (its hall), `426` and `446` for conventions.

## What the base already does, which these tests don't credit

#426 refuses `froxels` with `fog: background`, naming the sky's fog. AC6's first half passes at the base; its planted half
can't, since the plant doesn't exist. `tests/acceptance/426/background-fog.test.ts` still holds that refusal too and must
keep passing (Scope); it isn't run from here, since suites don't import each other.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/478 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/478/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the later files reuse; a later run clears the folders of runs that ended. Every
test draws on macOS's Metal device; off macOS it fails with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`.
Delete `tests/acceptance/478/node_modules` after a run.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each test's name starts `AC<n> #478.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#478.658f6aa3` | `ac1-fog-box.test.ts` | A 4 m fog box (density 0.2, albedo 1, edge 0) 8–12 m ahead under a 100 lx sun 45° up: the centre ray's transmittance exp(−0.8) within 1% per channel; the in-scatter at 10 pixels within 3% of the CPU reference; a ray 1.26 m clear of the box reads transmittance ≥ 0.9999 and in-scatter ≤ 10⁻⁶ of the centre's |
| AC2 `#478.cdfe8b91` | `ac2-hall-spot.test.ts` | The hall at night with fog and a shadowed spot across it, half its cone behind a partition wall: with the grid on, the `shafts` target is above 0 on every pixel whose ray runs 1.5 m inside the lit inner cone, exactly 0 on every pixel whose ray (and 1.5 m past its surface) and its 6-px neighbours' stay 0.5 m clear of the lit cone, at least 500 of each and 200 crossing the cone in the wall's shadow. Ten pixels 2 m inside the cone: the grid's `shafts` within 5% of the march's (the same hall without `froxels`); the grid-on frame's key says the march didn't draw and the fog drew as `froxels`, the grid-off one that the march drew |
| AC3 `#478.5548c031` | `ac3-cloud-layer.test.ts` | The layer (1,500–1,800 m, coverage 1, `noise: null`, density 0.005, default steps) seen straight up from the ground under a zenith sun: transmittance exp(−1.5 ÷ cos θ) within 2% per channel, θ the centre ray's 0.58° from vertical. At sunset (sun 4° up, physical sky), the in-scatter's luminance at the layer's top seen from 2,400 m is at least twice its base's seen from 900 m |
| AC4 `#478.3f83028a` | `ac4-seek-play.test.ts` | The fog box with drifting noise at frame 12 of 4 fps: played from 0 and sought have one pixel hash; under `froxel_jitter_by_frame_count` the sought frame's hash differs from the right program's |
| AC5 `#478.5578e1b3` | `ac5-volumes-off.test.ts` | At `rung: "effects_off"`: a document with fog, height fog, `froxels`, a fog box and a cloud layer has the pixel hash of the same document with no volume items, and of today's mist (no volume items, no `froxels`); its key says volumes off, fog `mist`. A cloud layer with `fallback: "bank"` (a `group@1` of five `puff@1`) has the pixel hash of the bank alone, which draws something, and its key names `bank`. A `figure` and a `data_view` (budget classes) holding a fog volume `haze` are each refused naming `haze` |
| AC6 `#478.0e0163f1` | `ac6-background-fog.test.ts` | The sky `dusk_sky` with `froxels` and `fog: background` is refused (a reply with a code) naming `dusk_sky`; with `fog: [0.5, 0.5, 0.5]` it's drawn; under `froxels_take_background_fog` the judge fails naming `dusk_sky` |
| AC7 `#478.e62ef25c` | `ac7-motion.test.ts` | On a reference Mac only: the motion fixture's 61 frames at 60 fps; 512 pixels, seeded (478) from those whose ray crosses the inner cone 0.5 m at both ends of the move and whose final is between 8 and 247 in every frame; no frame's code value in any channel off the mean of the frames before and after by more than 2; under `froxel_nearest_cell` a failure names the worst pixel and its frame |
| AC8 `#478.25034a2e` | `ac8-receding-floor.test.ts` | Uniform fog (0.03 per m, `exp`) under an ambient sky alone over a black floor, camera 1.5 m up and pitched 26° down: the centre column's 301 rows from 2 m to 47.5 m never darken as the floor recedes and none is more than 1 code value off the mean of its two neighbours, with the column rising at least 32 code values; under `froxel_nearest_slice` a failure names the first step, the nearest row that breaks either |
| AC9 `#478.cd1c9008` | `ac9-taste.test.ts` | Writes the three screenshots (The taste call) and reads `TASTE.json`: absent or on other SHA-256s INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

## Assumed surfaces

The issue and design name the fields and behaviors; these calls and reports are this job's choices, the most natural
extensions of the base's `deep-gpu run` / `view3d`. The implementer provides exactly these.

1. **Fields as the issue spells them**: `volume@1` items with `params.kind: fog | cloud` and their fields (`shape`, `size`,
   `density`, `albedo`, `edge`, `noise: {scale, amount, drift}` for fog, placed by `at.pos`; `bottom`, `top`, `coverage`,
   `density`, `noise`, `steps` for a cloud, which has no `at`), `params.fallback`, and the sky's `froxels: {cells, slices,
   range}`. A cloud's `noise: null` is "no noise": a uniform slab at its density × coverage.
2. **`volumes: true` on `view3d`**: each frame reports `volumes: {on, fog, march, items}`, the frame's key of which drew.
   `on` says volumes drew this frame; `fog` is what drew the sky's fog and height fog, `"froxels"` (the grid), `"mist"`
   (today's mist) or `"none"`; `march` says the per-pixel shaft march drew; `items` maps each `volume@1` item's ID to
   `"volume"` when it drew as a volume, its fallback's ID when that drew in its place, or `"none"`.
3. **`fog_points: [[x, y]]` on `view3d`** (view px, the pixel's centre): each frame reports `fog_points: [{at, transmittance:
   [r, g, b], in_scatter: [r, g, b]}]`, what that pixel's surface or sky reads from every volume along its ray (the grid and
   the cloud march): the transmittance from the camera to the surface (or out to the sky), and the light scattered toward
   the camera, linear, before exposure and tone mapping, in the light loop's units (a matte of albedo ρ under a sun of E
   lx reads ρE ÷ π).
4. **The `shafts` target with the grid on** holds the grid's in-scatter at each pixel, as the surface or sky reads it, in
   the same units and place as #447's march (after any upsample, before tone mapping), so the two compare directly.
5. **`rung: "effects_off"` on `view3d`**: the frame draws as the ladder's effects-off rung (`deep_gpu::meter`'s rung names),
   where volumes are off. That is the switch AC5 uses for "volumes off"; the class and a GPU over budget aren't driven.
6. **Refusals** come back as the reply's `code` with the base's shape (`{code, reason}`), the reason naming the item:
   `items/<sky>/params/fog` as the base already writes it, and the volume's ID for a figure or a data view.
7. **Planted programs**, each reachable only through `deep-gpu run --planted <name>` (`Planted` in
   `crates/deep-gpu-layer/src/main.rs`); at the base every one is refused (`bad_input`):

| Name | The wrong program | Criterion |
|---|---|---|
| `froxel_jitter_by_frame_count` | Each cell's sample offset is hashed with the count of frames drawn in the session as well | AC4 |
| `froxels_take_background_fog` | The check lets `fog: background` through on a sky with `froxels` | AC6 |
| `froxel_nearest_cell` | Every lookup into the grid reads the nearest cell on all three axes | AC7 |
| `froxel_nearest_slice` | Every lookup interpolates across the screen but reads the nearest slice in depth | AC8 |

AC1, AC2, AC3, AC5 and AC9 name no wrong program.

## Readings where the issue leaves a choice

- **"A CPU single-scattering reference"** (AC1): f64, 20,000 steps through the box along the pixel's ray: σ × p × E ×
  exp(−σ s) × exp(−σ ℓ(s)) ds, with σ = 0.2, E = 100 lx, ℓ(s) the path from the point to the box's face toward the sun
  (the box attenuates the sunlight it scatters, as single scattering does), and an isotropic phase p = 1 ÷ 4π: neither
  the fog box nor the sky names a phase, and the shafts' `phase` belongs to `shafts`, which this sky doesn't have. The
  ten pixels sit 18–36 px and ±20 px off the centre, every ray entering by the front face and leaving by the back, 0.7 m
  or more inside the side faces. "A ray that misses the box" is pixel (300, 90).
- **"Sees no fog"**: transmittance at least 0.9999 and in-scatter at most 10⁻⁶ of the centre ray's.
- **"The hall with fog"** (AC2): #447's hall geometry at night (no sun, black sky, no ambient), uniform fog 0.05 per m
  (`fog: [1, 1, 1]`, `exp`), a 6,000 lm spot at (−4.5, 2, 0) shining along +x (rotation (0, −90, 0) of local −Z), inner
  15°, outer 25°, range 12, shadowed, and a partition (x −2.05 to −1.95, y 0 to 2, z −3 to 3) whose shadow takes the
  cone's lower half beyond it. The sky's `shafts` names the spot at full resolution with `phase: 0`, so the march and an
  isotropic grid scatter alike. "Inside the cone" is the inner cone, so the penumbra doesn't count; "nothing outside it" is
  exactly 0, judged 0.5 m clear of the outer cone.
- **"Shafts from the grid" and "the per-pixel march"**: the `shafts` target with `froxels` on the sky, and with it removed.
  "The march draws nothing" is the frame's key (`volumes.march: false`), with the grid-off frame's `true` as its control.
- **"Passes exp(−1.5) of the sun straight down"** (AC3): the transmittance the layer reports along a ray straight up, the
  same slab the sun crosses straight down. **"At sunset its sunlit top is at least twice as bright as its base"**: the
  in-scatter's luminance (Rec. 709 weights) of the layer's top seen from above against its base seen from below, both
  looking 16.7° from level across the sun's azimuth, the sun 4° up through the physical atmosphere.
- **"The fog fixture"** (AC4): AC1's fog box with drifting noise (scale 1 m, amount 0.5, 0.25 m/s), so the frame depends
  on t. "The frame at t": frame 12 at 4 fps. "Changes the seeked frame's hash": differs from the right program's.
- **"Volumes off"** (AC5): the effects-off rung (Assumed surfaces 5). "Byte for byte": the pixel hash. "The same document
  with no volume items" keeps the sky's `froxels`; "today's mist" is also held as that document without `froxels`, all
  three at the same rung. "Draws it": the layer's frame equals the bank drawn on its own, and the bank draws something.
- **"A figure or data view"**: the budget classes `figure` and `data_view`.
- **"Refused at check"** (AC6): the `view3d` call's refusal, as #426's test reads it; "checks" is drawn.
- **"The motion fixture"** (AC7): AC2's hall without the partition, every surface black (albedo 0, no specular), a
  1,500 lm spot, the camera moving 1 m along its view axis (from (4.5, 1.8, −5.5) toward (0, 1.5, 3)) over 60 frames at
  60 fps, frames 0 to 60 drawn, look `none` at exposure 1. With every surface black, a pixel's color comes from fog alone.
  "Value": the final's 8-bit code per channel. **"The reference Mac"**: the test reads `sysctl -n hw.model` and runs only
  when it is one of `scripts/benchmark.mjs`'s `references` models (this job ran on a Mac17,10, M5 Max, which is one);
  elsewhere it is INCONCLUSIVE. The 2-code bound is the issue's (drafted).
- **"Seen from 2 m to 50 m away"** (AC8): the floor distance along the ray of each row of the centre column (x = 50 of 101,
  401 px tall at a 60° vertical field), between 2 and 50 m: rows 44 to 344, 2.0 to 47.5 m. "Ambient light alone": the sky's
  `ambient_top` = `ambient_low` = 0.5, no light items, look `none` at unit scale. "The first step": the failing row nearest
  the camera.
- **The screenshots' place**: written to `docs/evidence/478/` at run time.

## The taste call

`ac9-taste.test.ts` writes, each a byte copy of the renderer's final target: `fog-box-sun.png` (AC1's fog box, EV 3
filmic), `hall-spot-shafts.png` (AC2's hall with the grid, EV 2 filmic) and `cloud-layer-sunset.png` (a cloud layer at
coverage 0.6 with noise, seen from 2,100 m with the sun 4° up through the physical sky, EV 14 filmic). The owner's answer
is recorded in `tests/acceptance/478/TASTE.json`:

```json
{"issue": 478, "criterion": "#478.cd1c9008", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"<file name>": sha256, … all three}, "note"?: string}
```

## Fixtures

None on disk: every document is made in `helpers.ts` and the test files.
