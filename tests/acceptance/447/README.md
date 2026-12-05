# Acceptance tests for #447: Sky and probes — the atmosphere, light shafts, reflection and irradiance probes, and the light bake

Written first, blind, from issue #447 (its Scope, Fields, twelve acceptance criteria and Proof line), the design sections
it links (`node scripts/design-section.mjs --issue 447`: Light without history; Light and the light policy; Material;
Light: area emission; Sky `sky@1`: atmosphere; Light probe `light.probe@1` and its capture set; Sky `sky@1`: light
shafts), its oracle page and base commit `4746e2084`, by a job that never saw an implementation of #447, any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The oracle page: one upstream test, for criterion 11 (the upstream reference's transmittance-to-top-of-atmosphere
  test over exponential profiles and an ozone tent). It judges the upstream reference's own functions and can't be fed
  ours, so it isn't ported: its property, the zenith transmittance equal to exp(−τ) of the profiles' optical depth, is
  held on our own reading (`zenithTransmittance` in `helpers.ts` integrates the issue's default fields).
- At the base: `crates/deep-gpu-layer` (`main.rs`'s planted table, `view3d.rs`, `view3d/parse.rs`, `view3d/reports.rs`:
  `shadows`, `cascades`, `clusters`, `pixel_hash`, `settling`), `crates/deep-canvas-scene3d` (`probe.rs`: the CPU
  capture and bake; `scene.rs`'s `probes`: the 8/4 cap refused `out_of_range` at `budget/probes/<type>` with no count,
  figures and data views refused at `items/<id>/kind`; `sky.rs`: fog, `fog_height`, `sun`, `environment`),
  `packages/jobs/asset-tools` (the `light` job kind and its tool `mesh/light.mjs`, an `irradiance-grid@1` of SH L1 per
  cell), and the suites `446`, `1634` and `444` for conventions.

## What the base already does, which these tests don't credit

The fill lights' cluster lists in policy order with their `clusters` report and the `cluster_arrival_order` plant
(#1634), local shadow maps with a `pixel_hash` per tile and `local_map_stale` (#446), probes captured on the CPU for the
probes diagnostic mode (#427). So AC7's first test and AC4's shadow half may pass at the base.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/447 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/447/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the later files reuse; a later run clears the folders of runs that ended. Every test
draws on macOS's Metal device; off macOS it fails with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`.
Delete `tests/acceptance/447/node_modules` after a run.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each test's name starts `AC<n> #447.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#447.b370b29c` | `ac1-atmosphere-tables.test.ts` | Six frames: transmittance and multiple scattering built at frames 0 and 4 only (4: `rayleigh` changes), the sky view at 0, 2 (camera turns), 3 (sun moves) and 4; `atmosphere_tables_every_frame` fails naming them. A sun channel from 60° to 2°: the key sun shades with illuminance × transmittance per channel within 1%; sunset's red/blue transmittance over 1.5 times noon's and every channel lower; sunset sought equals played by reading and pixel hash |
| AC2 `#447.d46c7704` | `ac2-recapture.test.ts` | A reflection probe over eight frames captures at 0, 3 (an item outside its influence, within far, moves), 4 (a light), 5 (the sky), 6 (an item inside), never at 1 (still), 2 (camera), 7; each recapture equals a clean process's capture by pixel hash; `probe_key_influence_only` fails naming frame 3. An irradiance probe with no bake: `settling`, not ready, the frame equal to the rooms without the probe; with its bake: ready, not settling, from that grid, a different frame |
| AC3 `#447.5c3b7657` | `ac3-probe-refusals.test.ts` | Nine reflection or five irradiance probes refused, naming `budget/probes/<type>` and the count; a figure (budget class `figure`) and a data view (profile `view`) with one probe refused naming it |
| AC4 `#447.9bd91c33` | `ac4-clean-rebuild.test.ts` | Seven kinds of change (item moves, changes shape, leaves; shadowed light moves; light brightens; spot turns; sky changes): every local map's and the probe's pixel hash equals a clean process's at that state; `local_map_stale` fails naming frame 1's map, `probe_key_omits_lights` frame 5's capture |
| AC5 `#447.0c1b1036` | `ac5-parity.test.ts` | Box (priority 1, falloff 0.2, parallax box) and ellipsoid (priority 0, falloff 0.3, parallax none) probes at eight floor points: weights within 0.02 and lookups within 1° of the closed forms below; `probe_parallax_none` fails naming the box's lookup. A baked grid read by the shader at five lit points within 2% of the CPU's trilinear reading of the same grid; four points behind the wall under 1% of the lit mean; `probe_grid_no_visibility` fails naming a dark point |
| AC6 `#447.f0818a7e` | `ac6-far-and-filter.test.ts` | Far 4 m, shadows off: the capture and key equal the courtyard's without a glowing beacon 5 m away; at far 6 m it shows (the control); `probe_capture_ignores_far` fails. A moving sun's environment `fast` at every frame, a fixed sun's `ggx` and built at frame 0 only; each frame 4 equal to a fresh seek's by pixel hash; `prefilter_fast_always` fails naming the fixed sun |
| AC7 `#447.1edbae1b` | `ac7-clusters-and-screen.test.ts` | 64 fill lights: every cluster's list equal in two processes; `cluster_arrival_order` (base) fails naming the cluster. A rect area light 2 m over a white floor taking emission from a 64 × 36 image (3/4 orange, 1/4 blue): the floor's red/green and blue/green within 2% of the image's linear mean; `area_emission_center_texel` fails |
| AC8 `#447.56c9fd4e` | `ac8-hall-shafts.test.ts` | The hall: the `shafts` target above 0 on every pixel whose ray runs at least 1.5 m through the beam (0.15 m inside its edge), exactly 0 on every pixel whose ray and its 6-px neighbours' stay 0.3 m clear of it, at least 500 of each; `shafts_ignore_shadow` fails naming the shadowed pixels. Frame 12 played and sought equal by pixel hash; `shafts_offset_from_frames_drawn` fails; shafts naming an unshadowed spot refused naming it |
| AC9 `#447.4662e7a5` | `ac9-no-history.test.ts` | The house at night (reflection probes, a screen-lit area light, a flickering lamp, a drifting camera) and the hall at dusk, each at 25 s: a fresh process, after playing from 0 and after seeking back from 40 s give one pixel hash, the fresh one not settling; `shafts_offset_from_frames_drawn` fails naming the played frame |
| AC10 `#447.a6529927` | `ac10-light-bake.test.ts` | `light_inputs` then the light job's tool: the same key and bytes twice, cells 16 × 6 × 8, every value finite, no lit-room cell outside the crate empty, the view ready on that key. Growing the crate at frame 2: a new inputs key; frames 0–1 ready, 2–3 stale and settling and equal to the rooms without the probe; ready again on the rerun bake; `bake_key_omits_content` fails |
| AC11 `#447.376d1342` | `ac11-transmittance-and-grid.test.ts` | Zenith sun from the ground: the transmittance within 1% of exp(−τ) and of (0.936, 0.864, 0.759); `ozone_half_width` within 1% of (0.931, 0.851, 0.758) and failing naming the green channel. The grid at ten lit floor points within 3% of a CPU reference (the light job's tracer at each point, 4,096 rays); five points behind the wall under 1% of the lit mean |
| AC12 `#447.56857fb8` | `ac12-taste.test.ts` | Writes the three screenshots (The taste call) and reads `TASTE.json`: absent or on other SHA-256s INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

## Assumed surfaces

The issue and design name the fields and behaviors; these calls and reports are this job's choices, the most natural
extensions of the base's `deep-gpu run` / `view3d`. The implementer provides exactly these.

1. **Fields as the design spells them**: `sky@1` `atmosphere: physical` with `planet`, `top`, `rayleigh`, `mie`, `ozone`,
   `multi_scattering`, `aerial_perspective`, `sun_disk` and the base's `sun: <light ID>` naming the key sun; `shafts:
   {lights, steps, resolution, phase}` on `sky@1`; `light.probe@1` with `type`, `size`, `shape`, `falloff`, `priority`,
   `reflection: {parallax, resolution}`, `irradiance: {spacing, bounces, rays, include, bake}`, `far`, `shadows`;
   `light.area@1` with `shape: rect`, `size`, `emission: <sha256>` (the image through the call's `assets`) and
   `emission_size`. A physical sky with no `environment` lights and reflects as `environment.from: sky`.
2. **`atmosphere: true` on `view3d`**: each frame reports `atmosphere: {tables: {transmittance, multiple_scattering,
   sky_view, aerial_perspective: {key, built}}, sun: {light, transmittance: [r, g, b], illuminance: [r, g, b]}}`. `built`
   says this frame built that table; `sun.transmittance` is the key sun's, from the camera's position (its height above
   y = 0 as its altitude) toward the sun; `sun.illuminance` is the lx per channel the light loop shades the key sun with.
3. **`probes: true` on `view3d`**: each frame reports `probes: [{id, type, key, captured, ready, stale, pixel_hash,
   grid}]`. A reflection probe's `key` is its capture key, `captured` says this frame captured all six faces, and
   `pixel_hash` is the SHA-256 hex of the capture's texels as shading reads them. An irradiance probe's `key` is its
   inputs key (as `light_inputs` gives it), `grid` the SHA-256 of the bake it shades from or null, `ready` true when a
   bake on the current key is in use, `stale` true when the only bake is on another key. A frame with any probe not ready
   reports `settling: true`, as the base's frame field.
4. **`environment: true` on `view3d`**: each frame reports `environment: {key, filter: "ggx" | "fast", built,
   pixel_hash}` for the prefiltered environment, `pixel_hash` the SHA-256 hex of its texels.
5. **`probe_points: [[x, y]]` on `view3d`** (view px): each captured frame reports, per point and as the shading pass
   computed them, `{at, position, normal, reflection: {weights: {probe ID: w}, environment: w, lookup: {probe ID: [x, y,
   z]}}, irradiance: [r, g, b] | null}`: the world surface point and normal, each reflection probe's blend weight and its
   cube lookup direction in the probe's frame, the environment's weight, and the irradiance the probes add, in lx (a
   matte of albedo ρ reads ρ E ÷ π).
6. **`targets: ["shafts"]`**: the scattered light the march adds, after the upsample and before tone mapping, linear f32
   RGBA at the view size, named by its SHA-256 as `frames[i].shafts` with extension `.f32`.
7. **`shadows: true`** (the base's): every local map row carries `pixel_hash`.
8. **`{call: "light_inputs", doc, probe}`**: the irradiance probe's inputs as the light job takes them, written to `out` as
   `<sha256>.glb` (the scene: the items `include` holds within range, the lights, the sky in `scenes[0].extras.sky`) and
   `<sha256>.json` (`{cells, bounds: {min, max}}`, cells the probe's size ÷ spacing); the reply is `{key, scene, probe,
   params: {probe, rays, bounces, seed}}`, `key` the inputs' content key. The tests run the light job's tool
   (`packages/jobs/asset-tools/mesh/run-light.mjs`, as the hub would) on them.
9. **`bakes: {<job ID>: {inputs: key, grid: sha256}}` on `view3d`**: the light job runs a probe's `irradiance.bake` names,
   each with the inputs key it ran on and its grid, whose bytes come through `assets`.
10. **Refusals** come back as the reply's `code` with the base's shape. Over the budget, the refusal holds
    `budget/probes/<type>` and the count as a number; a figure, a data view and an unshadowed shaft light name the item.
11. **Planted programs**, each reachable only through `deep-gpu run --planted <name>` (`Planted` in
    `crates/deep-gpu-layer/src/main.rs`); at the base every new one is refused (`bad_input`):

| Name | The wrong program | Criterion |
|---|---|---|
| `atmosphere_tables_every_frame` | Transmittance and multiple scattering rebuilt every frame | AC1 |
| `probe_key_influence_only` | A capture's key holds only the items inside its influence volume | AC2 |
| `probe_key_omits_lights` | A capture's key leaves out the lights | AC4 |
| `probe_parallax_none` | Every probe looks up the plain reflected ray | AC5 |
| `probe_grid_no_visibility` | The grid is read trilinearly with no visibility term | AC5 |
| `probe_capture_ignores_far` | A capture draws everything in `include` whatever its distance | AC6 |
| `prefilter_fast_always` | The environment always takes the fast filter | AC6 |
| `area_emission_center_texel` | A textured area light takes the source's finest mip at its centre | AC7 |
| `shafts_ignore_shadow` | The march doesn't read the shadow map | AC8 |
| `shafts_offset_from_frames_drawn` | The march's offset hashes the count of frames drawn in the session | AC8, AC9 |
| `bake_key_omits_content` | The inputs key leaves out the items' content keys | AC10 |
| `ozone_half_width` | The ozone tent at half its width | AC11 |

`local_map_stale` (#446) and `cluster_arrival_order` (#1634) are at the base. AC3 and AC12 need no plant.

## Readings where the issue leaves a choice

- **"Seeking to sunset equals playing to it"**: frame 20 of a 5 s sun channel at 4 fps, sought and played, equal by the
  reported transmittance and the pixel hash.
- **"Tinted by transmittance"**: held on the report (`sun.illuminance` = illuminance × color × transmittance per
  channel) and on the transmittance reddening toward the horizon.
- **"An item it can see, inside its influence volume or not"**: every item within far, occluded or not, as the capture
  set's key says. "Never from the camera": a camera move doesn't recapture.
- **"A clean capture" and "a clean rebuild"**: the same document state drawn first in a fresh process.
- **"Each kind of change that touches its inputs"**: an item's transform, shape and presence (`visible: false`), a
  shadowed light's position, a light's power, a spot's rotation and the sky's ambient.
- **"Box and sphere blending"**: an ellipsoid stands for the sphere. Their closed forms, this job's choice: a box's weight
  is clamp(minₖ (hₖ − |qₖ|) ÷ (falloff × hₖ), 0, 1), an ellipsoid's clamp((1 − |q ÷ h|) ÷ falloff, 0, 1), with q the point
  from the centre and h the half size; probes blend in priority order, each taking its weight of what the earlier ones
  left, the environment the rest. Box parallax looks up the direction from the centre to where the reflected ray leaves
  the box.
- **"A CPU reference"**: in AC5, the CPU's trilinear SH L1 reading of the same grid file at interior points (the shader's
  parity); in AC11, an independent trace at each floor point by the light job's own tracer with 4,096 rays, the irradiance
  at the floor's normal from SH L1 (π Y₀₀ L₀₀ + 2π⁄3 Y₁ L₁). Floor points sit at cell centres in x and z. "Behind the wall"
  is the dark room's floor.
- **"The scattered light"**: the `shafts` target. "Above zero" is any channel over 0, "zero" exactly 0, judged away from
  the beam's edges as the table above says.
- **"A render-back"**: a `view3d` frame of the document at t; the house at night is #446's house with reflection probes,
  a chrome vase, a television area light taking emission from an image, a lamp channel and a camera drift, at 2 fps.
- **"Fills a grid whole"**: every cell finite and every lit-room cell outside the crate holding light, from one bake.
- **The planted ozone's numbers**: a tent of half the width with the same peak gives (0.940, 0.876, 0.759) by this
  suite's own integral, not the issue's (0.931, 0.851, 0.758), which means about 1.5 times the default ozone column. The
  test holds the issue's numbers, as given, and that the reading fails the default's 1% on green; a dispute goes to the
  redraft.
- **The screenshots' place**: written to `docs/evidence/447/` at run time.

## The taste call

`ac12-taste.test.ts` writes, each a byte copy of the renderer's final target: `atmosphere-sunset.png` (a keep and towers
under the physical sky with the sun 4° up, EV 14 filmic), `shafts-hall.png` (the hall, EV 12 filmic) and
`probes-rooms.png` (the two rooms with a chrome ball, a reflection probe and the baked grid, EV 3 filmic). The owner's
answer is recorded in `tests/acceptance/447/TASTE.json`:

```json
{"issue": 447, "criterion": "#447.56857fb8", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"<file name>": sha256, … all three}, "note"?: string}
```

## Fixtures

None on disk: every document, the screen image and the probe JSONs are made in `helpers.ts` and the test files. The
rooms: a lit room (x −4 to 0) with a 2,000 lm lamp and a crate, a dark room (x 0.2 to 4.2) behind a 3 m wall, no roof, a
dark sky, an irradiance probe over both at 0.5 m. The hall: 10 × 4 × 12 m, a 3 × 1.7 m window in its south wall, an
80,000 lx sun 35° up behind it, fog with a height layer. The house at night is copied from #446's suite.
