# Acceptance tests for #487: light functions and the vertex offset

Written first, blind, from issue #487 (its Scope, Fields, five acceptance criteria and Proof line), the design sections it
links (`node scripts/design-section.mjs --issue 487`: Light without history; Light and the light policy; Light: light
function) and those the brief names in `docs/canvas-primitives.md` (Operator output; Operator output: vertex steps
before skinning; Geometry audit; Geometry audit: scenes), its oracle page and base commit `2d3d772a4` ("Merge pull
request #4831 …"), by a job that never saw an implementation of #487, any other worktree, branch, stash or pull request.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- The oracle page: one upstream test, for criterion 1 (the upstream reference's spot and image-filtered projection light
  power tests, which integrate a light's intensity over the sphere and hold it to the closed-form flux within 1e-3). It
  judges the upstream reference's own functions and can't be fed ours, so it isn't ported: its property, a filtered
  spot's integrated flux equal to its declared lumens, is held on our own check's f64 integration (`emitted_lm`, within
  0.1% as the criterion asks), and end to end on the wall.
- At the base: `crates/deep-gpu-layer` (`main.rs`: `Planted` and `--planted`, an unknown name answered
  `{"ok": false, "code": "bad_input"}`; `view3d.rs` and `view3d/parse.rs`: targets `linear` and `ids`, `picks`,
  `notices`, `clicks` with `hit.margin`, `timings` (`gpu_ms`), `counts` (`encoded`, `meshes_built`, `instances_written`,
  `element_uploads`); the pick reads the object-ID target); `crates/deep-canvas-scene3d` (`light.rs`: a spot's power
  counts the whole sphere, `inner` and `outer` half angles; `gpu.rs`: `vertex_offset` registered in `gpu.output@1`, read
  by nothing); `crates/deep-canvas` (`steps.rs`: `position@1`, `sample@1`, `atan2@1`, `t@1`, `discard_if@1`);
  `crates/deep-canvas-effects` (`check.rs`: `position` takes `space: world`); `crates/deep-show` (`geometry_audit.rs`);
  `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`/`idleSince`), `scripts/throttle.mjs` (`gpuMark`/`gpuOthersSince`);
  and the suites `485` (the house, the cel response, the merge base built apart, the taste test), `447` (layout,
  `lane.json`, `twins.json`), `446` and `3025` (material operators, `discard_if`), `4653` (an operator's texture input),
  `1637` (the object-ID target, `cull_report`), `1936` (the scene audit through `deep-show run`), `307` (a still scene
  read by counters) and `405-redraft-ac4` (budgets).

## What the base already does, which these tests don't credit

A material operator's light response (#485), so the cel house draws at the base and AC4's GPU-time reading may come out
the same there; the scene audit (#1936), which reads each item's true shape; clicks that pick from the object-ID target;
`discard_if` in color, shadows and the ID pass; frustum culling of whole items. Nothing reads a light's `function` or a
material operator's `vertex_offset`.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/487 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/487/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the later files reuse; `ac3` also builds `deep-show` with `--no-default-features
--features full` the same way. `ac4` exports the merge base (`git merge-base HEAD origin/main`) with `git archive` into
`target/acceptance-487-base/<sha>/` and builds its `deep-gpu` there with that folder's own `target/`, kept so later runs
build warm. Every test draws on macOS's Metal device; off macOS it fails with a message starting `INCONCLUSIVE:`. The lane
is in `lane.json`. Delete `tests/acceptance/487/node_modules` after a run.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each test's name starts `AC<n> #487.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#487.a86a7ef7` | `ac1-lumens.test.ts` | The wall (below) under an 800 lm spot through the star image and under the same spot plain: the linear target's mean luminance within 1%; the star spot's `light_functions` row names `star` and `flux`, its `emitted_lm` 800 within 0.1%, its first sample at t = 0 with a `mean` of 0.4 ± 0.01 per channel. `normalize_by_max` fails naming `gobo_spot`, with the wall between 30% and 50% of the plain spot's |
| AC2 `#487.06fb5242` | `ac2-unstable.test.ts` | The pulse (0.5 + 0.5 × sin(2π t)) refused `{code: "light_function.unstable", light: "gobo_spot", spread: 1 ± 0.01}`; the sweep answered, no `light_function.unstable` notice, its samples' mean luminance within 1% of each other; a sun with `function` refused naming `sun_key` |
| AC3 `#487.291d31a7` | `ac3-vertex-offset.test.ts` | Test 1: the field's `grass_edge` holds pixels in the object-ID target; `grass_far` (asked 0.5 m) draws centred 0.3 m ± 0.01 m from its rest 0.95 m up, with an `operator.offset_clamped` notice naming `sway_far`; `sway_free` (no `offset_max`) refused naming `offset_max` and `sway_free`; the scene audit FAILs on exactly the control `grass_inside` in the wall (`geometry.overlap`, `grass_inside` and `wall`) and raises nothing on `grass_sways_in`; `cull_ignores_offset_max` fails naming `grass_edge`. Test 2: clicks with `hit.margin` 0 at the swayed tip (236, 70) pick `grass_pick`, at its rest (200, 70) and through its hole (208, 210) pick `backdrop`; `ids_without_offset` fails naming `pixel (200, 70)` |
| AC4 `#487.ab04ad11` | `ac4-budgets.test.ts` | Test 1: per run, the cel house's median `gpu_ms` over frames 4–23 at 1920 × 1080 ÷ the merge base's house with the default lobe, after one warm-up of each; `judgeLimit` on five runs against 1.02. Test 2: five fresh runs of the still scene (below), each the slowest `ms` of any light and sampled time, `judgeLimit` against 5; and the still scene over four frames with `counts`: frame 0 encodes at least one batch, frames 1–3 encode nothing and build, write and upload nothing |
| AC5 `#487.810039ce` | `ac5-taste.test.ts` | Writes the two screenshots (The taste call) and reads `TASTE.json`: absent or on other SHA-256s INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

A timing `judgeLimit` doesn't PASS (off the reference Macs, under one idle core, another process's GPU work over its
line, or five runs that don't agree) fails with `INCONCLUSIVE:` and the readings and loads, never passes; `FAIL` fails.

## Assumed surfaces

The issue and design name the fields and behaviors; these calls, reports and refusals are this job's choices, the most
natural extensions of the base's `deep-gpu run` / `view3d` and `deep-show run`. The implementer provides exactly these.

1. **A light's function**: `params.function: <a gpu.material@1 item's ID>` and `params.normalize: "flux" | "none"` on
   `light.point@1`, `light.spot@1` and `light.area@1`. The function item is a material operator (`params.kind:
   "material"`, as #4653's) whose `outputs` are exactly `{filter: <a vec3 step>}`. Its steps read the core's inputs
   `dir` and `uv` by bare name, as #485's responses read theirs; `t@1` reads t and `seed@1` the light's seed; its own
   inputs are the base's (here a `texture` input whose `from.texture` is a SHA-256 the call's `assets` maps to a PNG).
   `uv` is (0.5, 0.5) on the spot's axis, and turning `dir` about the axis turns `uv` about (0.5, 0.5).
2. **`light_functions: true` on `view3d`**: each frame reports `light_functions: [{light, function, normalize,
   emitted_lm, samples: [{t, mean: [r, g, b], ms}]}]`, a row for each light with a function. `samples` are the check's
   sampled times in order, the first t = 0; `mean` is the filter's mean over the light's directions on the 64 × 64 grid,
   before normalization; `ms` is the wall time normalizing that light at that time took when the check computed it;
   `emitted_lm` is the check's own f64 integral of the light's intensity, filter and normalization applied, over the
   sphere.
3. **Refusals** come back as the reply's `code`, with the base's shape. A pulsing function: `{code:
   "light_function.unstable", light: <ID>, spread: <(max − min) ÷ max of the mean luminance over the sampled times, a
   fraction>}`. A function on a sun: any code, naming the light's ID. A material operator that writes `vertex_offset`
   with no `offset_max`: any code, naming `offset_max` and the operator's ID.
4. **The vertex offset**: a `gpu.material@1` writes `outputs.vertex_offset: <a vec3 step>` (m, object space) under
   `params.offset_max: m`. Its vertex steps read `position@1 {space: world}` as the vertex's position at rest, so an
   offset can grow with height; its pixel steps read the same step as the fragment's world position. A clamp raises a
   frame notice `{code: "operator.offset_clamped", op: <the operator's ID>, …}` in `frames[i].notices`.
5. **Picks** are the base's: `clicks: [{frame, at: [x, y]}]` and `hit: {margin}` on `view3d`, each answer
   `frames[i].clicks[k].pick` the item ID or null; the `ids` target with `picks`.
6. **The geometry audit** is the base's scene audit through `deep-show run`, as #1936's suite drives it: one stored scene
   that is the deliverable of one claim whose requirement is `{kind: "geometry.audit", scope: "scene", support:
   {floating: ["ground"]}}`, judged by `verdict`; a document holding material operators requires `effects`.
7. **`timings`** and **`counts`** are the base's: `gpu_ms` per frame; `encoded`, `meshes_built`, `instances_written`,
   `element_uploads`.
8. **Planted programs**, each reachable only through `deep-gpu run --planted <name>` (`Planted` in
   `crates/deep-gpu-layer/src/main.rs`); at the base each is refused (`bad_input`):

| Name | The wrong program | Criterion |
|---|---|---|
| `normalize_by_max` | `normalize: flux` divides the filter by its maximum luminance over the grid instead of its mean | AC1 |
| `cull_ignores_offset_max` | Culling tests an item's bounds at rest, not grown by its operator's `offset_max` | AC3 |
| `ids_without_offset` | The object-ID pass draws each vertex at rest, without `vertex_offset` | AC3 |

9. **`tests/acceptance/487/TASTE.json`** records the taste call, the one file anyone adds to this folder after this
   commit, and only to record the owner's answer: `{"issue": 487, "criterion": "#487.810039ce", "verdict": "looks_right"
   | "looks_wrong", "who", "when": ISO 8601, "screenshots": {name → sha256 for the two PNGs}, "note"?}`.

## Fixtures

None on disk: every document and the star image are made in `helpers.ts` and the test files.

- **The star image**: 256 × 256 PNG, ten white rays on black, each 14.4° of every 36° about the image's centre, so 40% of
  every circle about the centre is lit. Binary pixels decode to exactly 0 and 1 whether read as sRGB or linear. Over the
  disk the image's square holds, 39.99% of pixels are lit (40.12% over the whole square). Because the rays are wedges about
  the centre, their share of the cone is 40% however `uv` maps a direction's angle from the axis, as long as it keeps its
  turn about the axis: in solid angle, on the 64 × 64 grid, or on the wall.
- **The wall**: a 4 × 4 m matte plaster (ρ 0.8) in the plane z = 0, a black sky with no ambient, an orthographic camera
  from +Z, 3 m across 400 × 400 px; the spot `gobo_spot` 1 m in front, pointing at it (−Z), 800 lm, inner 44°, outer 45°,
  range 1,000 m (the range's fade under 1e-12). The cone's footprint (1 m radius) lies inside the view, so the frame's mean
  luminance is proportional to the flux reaching the wall.
- **The pulse**: filter 0.5 + 0.5 × sin(2π t) in every channel. **The sweep**: 0.5 + 0.5 × sin(6φ + 2π t), φ the angle of
  uv − (0.5, 0.5): six rays turning about the axis, one turn every six seconds. Its mean is 0.5 at every t over any
  grid with a quarter-turn symmetry and under any weighting that is round the axis.
- **The grass**: blades are `mark.box@1` 0.04 × 1 × 0.04 m standing on y = 0, under an orthographic camera from +Z on
  (0, 0.5, 0), 2 m across 400 × 300 px (200 px per m), a backdrop 1 m behind. The operator `sway` writes `vertex_offset =
  (A × y, 0, 0)`, y the vertex's world height, `offset_max` 0.3. The field: five blades in view and `grass_edge`, whose
  base is centred 0.25 m left of the frustum's left edge (x = −1.25), A = 0.3, so its tip reaches 0.07 m into view.
  `grass_far`: A = 0.5, clamped from 0.6 m up. `grass_pick`: 0.1 m wide, A = 0.2, a `discard_if` hole from 0.1 m to
  0.3 m up. The audit's scene: a ground, a 0.2 m wall from x = 0.15 to 0.35, `grass_sways_in` at x = 0 whose tip sways
  0.3 m into it, and the control `grass_inside`, standing in the wall at rest.
- **The house**: #485's (#446's house at night) at 1920 × 1080 under a filmic look at EV 1.5. The cel house sets the
  operator `cel` (light: #485's three-band cel response, ambient `core.ambient@1`) on every material.
- **The still scene**: the wall with the star spot and a second spot `pan_spot` through the sweep, and three swaying
  blades in front of it.

## Readings where the issue leaves a choice

- **"Covering 40% of its cone"**: the rays above; the reported `mean` reads 0.4 ± 0.01 per channel.
- **"Emits 800 lm … by the check's own f64 integration"**: the report's `emitted_lm`, within 0.1%. **"Renders within 1%
  of the plain spot's mean luminance"**: the frame's mean luminance (Rec. 709 weights) on the linear target. **"Leaves
  the wall at about 40%"**: between 30% and 50%. **"Naming the light"**: a failure message holds `gobo_spot`.
- **"A spread of 100%"**: `spread` 1 within 0.01, a fraction. **"Pans its pattern across the cone at a constant mean"**:
  six rays that turn about the axis, since a pattern slid sideways through a round cone changes its mean as it moves.
  "Passes" is answered, with no unstable notice and the sampled means within 1%.
- **"A field of grass"**: separate blade items, so "the element" a planted culling drops is the blade's item ID.
  **"Still draws"**: pixels of it in the object-ID target. **"Draws clamped at 0.3 m"**: the blade's ID pixels on the row
  0.95 m up centred 0.3 m from rest within 0.01 m (two pixels).
- **"Finds no interpenetration where a tip sways into a wall"**: no issue on `grass_sways_in`, while the control in the
  wall is reported, so the audit ran on these shapes.
- **"A click on the rest position it left"**: 0.9 m up, where the blade has moved 0.18 m, beyond its 0.05 m half width,
  with `hit.margin` 0 so the base's 3 px nearest-ID search doesn't reach the moved blade. **"Naming the pixel"**: `pixel
  (200, 70)`.
- **"Costs no more GPU time … than with the default lobe, within 2%, compared with the merge base"**: the cel house on
  this build against the house with no response on the merge base's build, run by run, at most 1.02.
- **"Under 5 ms per light and sampled time at check"**: every sample's `ms`, five fresh processes, the slowest of each.
- **"A still scene draws nothing"**: by counters, as #307's suite reads the same sentence, since `view3d` presents every
  frame it is asked for.
- **The screenshots' place**: written to `docs/evidence/487/` at run time.

## The taste call

`ac5-taste.test.ts` writes, each a byte copy of the renderer's final target: `star-spot-wall.png` (a plaster wall and a
board floor, the star spot 1.2 m from the wall, EV 6 filmic, 960 × 540) and `swaying-grass.png` (192 blades swaying in a
wave across the field at t = 0.5 s under a low sun, EV 12 filmic). The owner's answer is recorded in `TASTE.json`
(Assumed surfaces, 9).

## Not tested, because no criterion asks

Point and area lights with a function (the criteria use spots); `normalize: none`; `dir` and `seed` as inputs; a channel
a function reads; probe captures and rays running the same graph; the offset growing shadow casters; physics reading the
shape without the offset; `vertex_space: bind`; and a status color. The implementer owes these a mapping or a note
(AGENTS.md: review requirement → change → proof).
