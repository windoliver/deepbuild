# Acceptance tests for #475: ray-traced light, its structures, shadows, ambient occlusion and fallback

Written blind, before any implementation, from issue #475 (its Scope, Fields, eleven acceptance criteria and Proof line),
the design sections it links (`node scripts/design-section.mjs --issue 475`: Ray-traced light, Decided, Light and the
light policy, Light: ray traced), its oracle page and the base commit `2f549b7ecb` ("Merge pull request #5978 …"). No
other branch or worktree was read. The implementer never edits these files; a dispute goes to this job's blind redraft
(AGENTS.md, Proof). `TASTE.json` is the one file anyone adds here, and only to record the taste call.

## What was read

- Issue #475, live. Its oracle page (`doneright/oracles/issues/475.md` on `DeepBuildAI/deepbuild`, branch `doneright`):
  upstream tests for criteria 1 and 2 only. **Neither is ported.** One is an upstream renderer's C++ integrator test over
  its own scene classes, which checks that renderer's path tracer, not our rays; the other is a set of an upstream
  renderer's scene files rendered by that renderer against its own stored images, with ambient occlusion checked as whole
  images, not at points. Neither runs against our output. Their properties are held here on our own fixtures: a CPU path
  tracer in f64 for the rect light's shadow (AC1) and an ambient-occlusion integral out to a length (AC2), both reviewed
  test code in `reference.ts`.
- Spike #2435's report (`spikes/2435/README.md`) for the forms #475 takes: the candidate loop, one build call for a new
  bottom level and its top level, merged surfaces on the same vertices, and a rebuild every frame (wgpu-core never
  updates). Issue #474 was closed as not planned, so no spike report with ray-class verdicts exists; AC8 plants them, and
  every other ray test plants the hardware class's verdict too (Assumed surfaces 3).
- For surfaces and patterns only: `tests/acceptance/446/` (`deep-gpu run`, `view3d`, the `--planted` table, the taste
  record), `2435/`, `526/gpu/` (the pre-skin fixture, the walker, `counts.skinning`, the merge base's build), `422/` (the
  castle), `419/` (the look's samples, PNG and APNG), `423/` (JSON helpers), `140/gpu/` (test adapters through
  `--adapters`, the `adapter` call's feature table), `447/` and `459-fixtures/` (an area light's `power`), `1988/glb.ts`.
- At the base, for names only: `crates/deep-gpu/src/seam.rs` (the feature table, test adapters, a software adapter is
  `type: cpu`), `crates/deep-gpu-layer/src/view3d_args.rs` (`class: live | export | render_back`, `seeks`, `receipt`,
  `counts`, `rung`, `window`), the step names (`uv0@1`, `screen_uv@1`, `fract@1`, `lt@1`, `discard_if@1`).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/475 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/475/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`. `ac4-fallback.test.ts` also writes the merge base's tree with `git archive` into
`target/acceptance-475-main/` and builds its `deep-gpu` the same way. `lane.json` says the lane runs this folder alone.
Every drawing test needs macOS's Metal device and reads `INCONCLUSIVE` elsewhere; a test that needs rays and runs on an
adapter that grants no ray queries reads `BLOCKED`, naming what the adapter granted. Nothing here passes unrun.

## At the base

`BASE-FAILURE.txt`: the type check passes; the suite's run at the base got no test grant in its 60-minute wait, so it
is INCONCLUSIVE, not run. Read from the base's source, every drawing test would fail at its first `deep-gpu run`,
which answers the unknown `--ray-verdicts` with `bad_input`, and AC9's report test would read BLOCKED.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped. Each test's title starts `AC<n> #475.<id>`. `twins.json` maps each criterion to its planted programs.

| AC | ID | File | Tests and the wrong programs they fail on |
|---|---|---|---|
| 1 | `#475.67d6b2d6` | `ac1-rect-shadow.test.ts` | A black 0.6 × 0.6 m box under a 0.3 × 0.3 m rect light 2 m up, at 256 samples of 4 shadow rays: the floor's illuminance at 20 points (7 × 7 px each) within 3% of the f64 path tracer, and the penumbra (6 ∫ v (1 − v) dx) at least 3 times wider under the 0.3 m box than the 0.05 m one. Twin `shadow_rays_to_centre` fails naming the penumbra |
| 2 | `#475.e2ed9af3` | `ac2-ambient-occlusion.test.ts` | A 1 m cube on a floor, `ao.length` 1 m: the `ao` target at 10 points 0.01 to 0.8 m from its foot within 3% of the cosine-weighted integral out to 1 m, and exactly 1 on every pixel (at least 50,000) farther than 1 m from the cube. Twin `ao_rays_unbounded` fails naming those points |
| 3 | `#475.b9e6afc0` | `ac3-seek-and-arm.test.ts` | Frame 15 of a figure raising an arm has one pixel hash played and sought, in the live view with its frame-history window and in a render-back at 64 samples; twin `seed_from_frames_drawn` fails. The skinned arm's shadow on the floor at 20 times against the same pose frozen as a static mesh, within 1 code value; twin `refit_rest_pose` fails naming 0.50 s and 0.75 s |
| 4 | `#475.8cff958c` | `ac4-fallback.test.ts` | On a software test adapter without ray queries, and with `rays: off`, the final and linear targets equal the merge base's byte for byte. One revision drawn with rays and with rays off: two snapshot keys, receipts naming `rays` and `without_history`, each cached under its own key; twin `snapshot_key_omits_light` answers the rays-off request with the rays snapshot and fails |
| 5 | `#475.bfe08e53` | `ac5-export-after-live.test.ts` | The arm exported with rays at 64 samples (frames 0, 5, 10) has the same final and linear bytes after the live view played 20 frames in the same process as alone in a fresh one; twin `seed_from_frames_drawn` fails naming frame 5 |
| 6 | `#475.2688fb04` | `ac6-preskin-refit.test.ts` | #526's pass-count fixture (the 10,000-vertex walker, a sun with 3 cascades, two shadowed spots, the look's ao) with rays on: 10,000 vertices of `walker` through the palette for the evaluated time, all in `preskin`. Twin `refit_skins_itself` puts 20,000 and fails naming the refit |
| 7 | `#475.732f1610` | `ac7-discards.test.ts` | A 1 m plate 1 m above a floor whose operator discards where fract(4 u) < 0.5, under a sun straight down: at 12 stripe centres no direct sun (under 0.1% of the full sun), at 9 gap centres the full sun within 1%, each within 1% of the full sun of the same frame drawn with rays off. A second plate whose discard reads `screen_uv`: the receipt names it, the sun and `discard_if_reads_view`. Twin `candidate_ignores_discard` fails naming the gap at x = 0.0625 |
| 8 | `#475.255d1869` | `ac8-ray-class.test.ts` | The castle under auto on six test adapters (the hardware class as `Apple M3`, `Apple M5 Max`, `Apple M11 Ultra`; the emulated class as `Apple M1`, `Apple M2`; an unnamed class `photonic` as `Apple Q9 Studio`), under the verdicts hardware yes, emulated no and then swapped: each receipt names the light its class's verdict gives, the unnamed class today's light under both. Twin `auto_by_name` fails naming the M5, the M11 Ultra (first verdicts) and the M2 (swapped); twin `auto_unnamed_as_hardware` fails naming the Q9 |
| 9 | `#475.c12b387e` | `ac9-pane-candidates.test.ts` | A pane of 10,000 triangles (a 100 × 50 grid of cells over 1 m², transmittance 0.5) above a floor, 100,000 shadow rays (500 × 200 px, one sample, one ray each): mean transmittance 0.5 within 1%. Twin `candidate_applied_twice` reads 0.2 to 0.3 and fails. The report's M1 and M3 rows (BLOCKED until both are measured) |
| 10 | `#475.c02a16aa` | `ac10-zero-scale.test.ts` | A part growing from scale 0 (held to 0.1 s) to 1 over 0.5 s: frames 0 to 2 have no instance of it in the top level and the pixel hash of the frame with it removed; every frame counts 0 non-finite values and the device raises nothing; at full scale the top level holds it. Twin `keeps_zero_scale_instance` fails naming the part |
| 11 | `#475.796c19c5` | `ac11-taste.test.ts` | Writes the pictures below from this run's final targets and reads `TASTE.json`: absent or on other SHA-256s INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

## Assumed surfaces

The issue and design name the fields (`rays`, `effects`, `ao.length`, `per_sample`, `light: rays | without_history` in
key and receipt) but not the calls and reports a test reads them through. Each item below is this job's choice, the most
natural extension of the base's `deep-gpu run` and `view3d`. The implementer provides exactly these.

1. **`light_policy` on the document** takes the issue's fields: `rays: auto | off`, `effects: [shadows | reflections |
   ao | gi]`, `ao: {length}`, `per_sample: {shadow, reflection, ao, gi}`. Fixtures name the effects they judge.
2. **`rays: "off"` on a `view3d` call** is the request's light policy for that draw: the same document revision drawn
   with rays off. A call without it draws as the document says.
3. **The ray class and the spike's verdicts.** The macOS tier's feature table gains a gated row `ray_query` (wgpu's
   `EXPERIMENTAL_RAY_QUERY`). In test-seam builds, a test adapter in `--adapters <file>` may list `ray_query` among its
   `features` and carries `ray_class: string`, the class its feature table reports (the table names `hardware` and
   `emulated`; any other string is a class it doesn't name). `deep-gpu run --ray-verdicts <file>` (test-seam) plants the
   spike's verdicts, `{"hardware": "yes" | "no", "emulated": "yes" | "no"}`, in place of the shipped ones. Every ray test
   passes `{"hardware": "yes", "emulated": "no"}` and draws on this Mac's own adapter; the `adapter` call reports
   `granted` (with `ray_query` where the device has it, as #140's table rows) and `ray_class`.
4. **`receipt: true`** (the base's field) adds `receipt.light: "rays" | "without_history"`, the light that drew the call,
   and `receipt.maps_kept: [{light, item, reason}]`, one row per item for which a light keeps its shadow map with rays on;
   a caster whose `discard_if` reads a View step is `reason: "discard_if_reads_view"`.
5. **`snapshots: <folder>` on a `view3d` call with `class: "render_back"`** keeps render-back snapshots in that folder by
   key; each captured frame reports `snapshot: {key: string, cached: boolean}`, `cached` true when the snapshot was read
   from the folder rather than drawn.
6. **`targets: ["ao"]`** writes the ambient occlusion each pixel's surface takes, one little-endian f32 a pixel, rows top
   down, named by its SHA-256 with extension `f32`: 1 where nothing occludes.
7. **`instances: true`** reports, on each frame, `top_level: {instances: [item ID]}`, one entry per instance of the top
   level the frame traced. **`finite: true`** reports each frame's `nonfinite`, the count frames.finite takes over every
   float target the frame drew. **`errors: true`** reports the call's `device_errors: [string]`, what the device's
   uncaptured-error callback raised.
8. **A `mesh.asset@1` item's `material`** names the document material every primitive of it draws with, as a box's does;
   the item's `at` takes `scale: [x, y, z]`, and channels reach `items/<id>/at/scale/<k>`.
9. **`counts.skinning`** (#526's) lists a refit that skins vertices itself as a row whose `pass` contains `refit`.
10. **`docs/evidence/475/duplicates.json`**, the report AC9 names: `{"issue": 475, "machines": [{"chip": "Apple M1" |
    "Apple M3", "status": "measured", "offers_twice": boolean, "host": {"chip"}} | {"chip", "status": "BLOCKED",
    "reason"}]}`.
11. **Planted programs**, each reachable only through `deep-gpu run --planted <name>`:

| Name | The wrong program | Criterion |
|---|---|---|
| `shadow_rays_to_centre` | Every shadow ray aims at the light's centre, not at a point on its shape | AC1 |
| `ao_rays_unbounded` | Occlusion rays count hits at any distance, past `ao.length` | AC2 |
| `seed_from_frames_drawn` | A ray's seed adds the count of frames the process has drawn | AC3, AC5 |
| `refit_rest_pose` | A skinned mesh's bottom level stays built from its rest pose | AC3 |
| `snapshot_key_omits_light` | A render-back snapshot's key leaves out the light that drew it | AC4 |
| `refit_skins_itself` | The refit skins the mesh again from the palette, not from the pre-skinned buffer | AC6 |
| `candidate_ignores_discard` | The candidate test accepts every candidate of a part whose operator discards | AC7 |
| `auto_by_name` | auto keys on the adapter's name, `Apple M1` to emulated and `Apple M3` to hardware, any other name to no class | AC8 |
| `auto_unnamed_as_hardware` | auto takes a class the table doesn't name as hardware | AC8 |
| `candidate_applied_twice` | The candidate loop multiplies each colored candidate's transmittance in twice | AC9 |
| `keeps_zero_scale_instance` | The top level keeps an instance whose world transform has a scale of 0 | AC10 |

## Fixtures

None on disk: every document and mesh is built in `fixtures.ts`, `arm.ts` and `meshes.ts`. The measuring scenes stand
on a floor in the XY plane, +Z up, seen by an orthographic camera looking down from below any light (446's convention);
the figure raising its arm is glTF, +Y up, in #526's `walkDoc`.

- **The rect light** (AC1): `light.area@1`, `shape: rect`, 0.3 × 0.3 m, 2 m above the floor, facing down, `power` 40 lm,
  so its radiance is 40 ÷ (π × 0.09) nit, as #459's fixture reads an area light's power. `range` 100 m, so the window fade
  is under 10⁻⁶. The box is black and the sky dark, so a path from the light reaching a floor point through any other
  vertex carries nothing: the path tracer's answer is the direct integral over the light, which `reference.ts` takes on a
  64 × 64 grid of the light with an f64 ray-box test, at 4 points in each of the 49 pixels the test averages. The floor's
  linear radiance is ρ E ÷ π with ρ = 0.8 and no specular lobe.
- **The box foot** (AC2): a 1 m cube on a floor under a uniform white ambient sky, read through the `ao` target. The
  reference is the share of 96 × 96 cosine-weighted directions (a concentric disk lifted to the hemisphere) that travel
  1 m from the floor point without meeting the cube.
- **The figure raising an arm** (`meshes.ts`, `armRaiser`): a torso, a head, two legs and one arm, each an 8-sided tube of
  24 rings with caps, rigidly skinned to its joint; clip `raise` turns the arm 150° about Z over 1 s, 9 linear keys. The
  frozen pose is a static glb of the CPU-skinned positions (#526's `skinnedAt`) and the same triangles.
- **The pass-count fixture** (AC6) is #526's `passCountDoc` and `walker({vertices: 10000})`, imported, with rays on.
- **The plates** (AC7, AC9) are `gridGlb` meshes in the XY plane, u along +X from 0 to 1, so the stripes' centres are at
  x = −0.3125, −0.0625, 0.1875, 0.4375 and the gaps' between them at −0.1875, 0.0625, 0.3125.
- **The castle** (AC8) is `packs/examples/castle.json` in its own look with `packs/composites-1.0.0`, class showpiece.

## The taste call

`ac11-taste.test.ts` writes, from one run's final targets, byte for byte, to `docs/evidence/475/`, printing each SHA-256:
`rect-penumbra.png` (the rect light over the 0.3 m box), `ao-foot.png` (the cube's foot), `arm-shadow.png` (the arm at
0.5 s), `discard-stripes.png` (the stripes under the plate) and `arm-raise.apng` (the 20 frames of the raise at 20 fps).
They go on `refs/evidence/475` with `node scripts/evidence-media.mjs push 475 <file>…`, never into main's tree. The
owner's call goes in `tests/acceptance/475/TASTE.json`: `{"issue": 475, "criterion": "#475.796c19c5", "verdict":
"looks_right" | "looks_wrong", "who", "when", "screenshots": {<name>: <sha256>, … all five}}`. No other test reads a
picture to judge it.

## Readings where the issue leaves a choice

- **"2 m above a box"** is the light's centre 2 m above the floor, over the box's centre; **"the box rises"** is its
  height, 0.05 m and then 0.3 m. The penumbra is read along the row through the box's centre, beyond its side.
- **"Within 3%"** is relative to the reference at points where it reads at least about a quarter of the unshadowed light,
  each a mean over 7 × 7 px (AC1) or 3 × 3 px (AC2), so the GPU's sampling noise stays well under the band.
- **"Within 1 code value of the same pose frozen"** is held on every floor pixel both drawings show, allowing at most 20 a
  frame to differ by more: a floor pixel whose shadow ray grazes the arm's silhouette can fall either side on the
  difference between the GPU's pre-skin and the frozen mesh's f32 positions (#526 holds them within 1e-5 m, not bit for
  bit). The rest-pose twin differs on thousands.
- **"In the live view through its window"** is `class: live` with the look's frame history (`history: {mode: antialias,
  window: 8}`), played from 0 or jumped to the frame with the base's `seeks`.
- **"Byte for byte as before this task"** is the final and linear targets' SHA-256s against the merge base's `deep-gpu`,
  drawing the same document without the `rays` field the merge base doesn't know.
- **"No direct sun"** at a stripe's centre is under 0.1% of the full sun's radiance; the dark sky adds nothing.
- **"Reads about 0.25"** is 0.2 to 0.3.
- **"Frames at scale 0"** are frames 0, 1 and 2 at 20 fps, the channel holding 0 until 0.1 s and reaching 1 at 0.6 s.
- **The report on the M1 and the M3**: no M1 or M3 is at hand, so its test reads BLOCKED until a report row for each
  chip says `measured`.

## Not covered here

Reflections, global illumination and their budgets; the class budgets; caster sets beyond the mask, per-instance GPU
deforms, vertex offsets, waves and `shadow_filter` (only the `screen_uv` reason is held); the build order across command
buffers (the spike's report already shows it doesn't hold, and the issue's form is one build call); macOS older than 15;
the ladder turning effects off.
