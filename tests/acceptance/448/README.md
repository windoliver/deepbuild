# Acceptance tests for #448: Showpiece light — colored shadows, caustic patterns, area-light shadows, probe times and HDR crossfades

Written first, blind, from issue #448 (its Scope, Fields, eleven acceptance criteria and Proof line), the design sections
it links (`node scripts/design-section.mjs --issue 448`: Light without history; Light and the light policy; What's
decided, and what would reopen it; Light policy: colored shadows) and those they reference (Operator output and its
`shadow_filter`; Sky `sky@1`: environment; Light probe `light.probe@1`), its oracle page and base commit `2d3d772a4`, by
a job that never saw an implementation of #448, any other worktree, branch, stash or pull request. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The oracle page: no upstream test checks any of the eleven criteria; each is held here on our own fixtures and closed
  forms worked in f64.
- At the base: `crates/deep-gpu-layer` (`main.rs`'s planted table, `view3d/parse.rs`, `view3d/reports.rs`: `shadows`,
  `cascades`, `environment`, `timings`' `gpu_ms` and `passes_ms`, `pixel_hash`; `probes.rs`: `light_inputs` with `time`,
  `bakes` by job as a list, `probe_points`' `irradiance`), `crates/deep-canvas-scene3d` (`light.rs`: Material `shadow`
  refuses anything but `auto`, `cast` and `none`, `light.area@1`'s `shape: disk` takes `size` as its diameter; `sky.rs`:
  `environment.mix {to, by}` and the `sun_from` refusal; `probe.rs`: `times` and `mix`; `sets.rs`: `contact`),
  `crates/deep-scene3d-render/src/env_frame.rs` (one cube per key, `env_builds`), `crates/deep-canvas-effects/src/module.rs`
  (`shadow_filter`'s binding rule), `crates/deep-canvas-effects/src/check.rs` (`position@1` takes `space: world` only), and
  the suites `447`, `446`, `431`, `1729` (HDR files), `4744` (an operator item in a document) and `1017` (the perf lane's
  merge-base task) for conventions.

## What the base already does, which these tests don't credit

Area lights shade and take a point light's slot with a five-face map and a `pixel_hash` (#446, #447); `environment.mix`
with a number for `by` and one prefiltered cube per key; the sky's ambient by the normal; `sun_from` with a mix refused
`out_of_range` at `items/<sky>/params/environment/sun_from`; probe `times` with `light_inputs`' `time`; the
`operator_kind_rule` refusal of `shadow_filter` on a part that isn't see-through under `shadow: colored`; `contact` in the
light policy. So AC7's and AC9's first tests, AC8's cache test, parts of AC1, AC2, AC4, AC5 and AC10 may pass at the base.
`shadow: colored` is refused there (`out_of_range` at `items/<material>/params/shadow`), and every new planted name is
refused (`bad_input`).

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/448 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/448/tsconfig.json
```

The first file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a
folder named by the run's process, which the later files reuse. Every test draws on macOS's Metal device; off macOS it
fails with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`: AC6 and AC10 time the GPU. AC6 and AC10's
timings are best effort under load (AGENTS.md, Delivery): each prints its reading with the load average. Delete
`tests/acceptance/448/node_modules` after a run.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s (`readIssue`): the first 8 hex digits of SHA-256 of the criterion's text, trimmed,
white space collapsed. Each test's name starts `AC<n> #448.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#448.e1bd9866` | `ac1-hall-and-area-box.test.ts` | The hall (447's) four ways: under glass at transmission 1 every pixel of the floor's sunlit patch (inset 0.2 m) equals the open window's within 1% and the `shafts` target sums above 0; under the same glass with `shadow: cast` it equals the window walled up within 1%. A 0.3 m rect light 2 m up over a 0.4 × 0.02 × 0.4 m box: the floor at its centre under 10% of the bare floor's at 0.05 m, and the 10%-to-90% width of the visibility across its edge at 0.3 m at least 3 times that at 0.05 m |
| AC2 `#448.f5512d7b` | `ac2-probe-times.test.ts` | The house at dusk (sun 30° to −5°, lamps 0 to 800 lm, 10 s to 40 s), an irradiance probe with times 10 s and 40 s baked at each by the light job: a floor point's `probe_points` irradiance at 25 s the mean of 10 s and 40 s within 1% per channel, 5 s equal to 10 s and 45 s to 40 s exactly, the two bakes apart by over 5% in a channel, 25 s played from 0 equal to it sought by pixel hash |
| AC3 `#448.b2d43c5b` | `ac3-colored-shadows.test.ts` | Sun straight down at 10,000 lx: the floor under pane A (0.8, 0.4, 0.6) at 1 m, and under A and B (0.6, 0.8, 0.4) at 1.2 m, in lx per channel within 1%, in both item orders; A at blend, alpha 0.5, transmission 0: (9,000, 7,000, 8,000); the card's top 10,000 untinted; the floor under a box between the floor and the panes under 1%; 16 floor points under a mask leaf each black or 10,000 untinted, at least 4 of each; a recolor at frame 1 equals a clean render by pixel hash and reads the new tint. `colored_into_depth` fails naming `pane_a`, `colored_no_depth` naming `card`, `colored_key_omits_color` naming `pane_a: after its base color changed` |
| AC4 `#448.a80cc996` | `ac4-caustic-filter.test.ts` | A white pane at transmission 1 under `shadow: colored`, its operator's `shadow_filter` a checker of 1 and 0.25 in 0.1 m squares: the floor at 36 squares' centres 10,000 or 2,500 lx within 1%; a filter of 2: 10,000 within 1%; the operator on a `shadow: cast` part refused `operator_kind_rule`, naming `shadow_filter` and `glass_cast`. `shadow_filter_in_color_pass` and `shadow_filter_unclamped` fail naming a square's point |
| AC5 `#448.ab3f4ae3` | `ac5-hdr-crossfade.test.ts` | HDRs of radiance 1 and 3 at `by` 0.25: every pixel of a white metal sphere (roughness 0.5) and the background 1.5 within 1%; two patterned HDRs: a mirror sphere's every pixel 0.75 A + 0.25 B within 1/255; a channel on `by` from 0 to 1 over 9 frames: `environment.prefilters` 0 on frames 1 to 8, frame 5 played equal to sought; `sun_from` with the mix refused naming `sun_from`. `mix_prefilter_blended_each_frame` fails naming `items/sky/params/environment` |
| AC6 `#448.7c2475af` | `ac6-budgets.test.ts` | The castle at sunset (physical sky, PCSS on the sun, contact shadows, two reflection probes, a walking camera) at 2560 × 1664: every frame from 2 under 10 ms of GPU; frame 0's `scene3d.atmosphere_tables` under 0.5 ms and each `scene3d.probe_capture.<probe>` under 5 ms; the still castle's frames from 2 with empty `passes_ms`; AC8's area light's `scene3d.shadow_local.lamp` under 1 ms at 1080p; the house at 25 s to 34 s at 1080p, two probe times against one, median `gpu_ms` up under 0.2 ms. A 16³ grid's light job under 60 s and 2 GB of peak RSS; `benchmarks/budgets.json` valid against the merge base's, with a task whose reason names #448 |
| AC7 `#448.f0497754` | `ac7-area-closed-forms.test.ts` | A 0.5 m rect light of 800 lm 1 m over a white floor: 235.1 lx at the centre and the closed forms 158.5 lx and 64.9 lx at 0.5 m and 1 m off axis within 2%; a disk of radius 0.25 m: 239.7 lx; a ceiling point behind either light's plane under 0.5 lx. `area_light_as_point` fails naming the centre |
| AC8 `#448.83f136ed` | `ac8-area-penumbra.test.ts` | A 0.1 × 1 × 0.2 m post 0.5 m off the nadir of a rect light 2 m up: the 10%-to-90% width of the floor's visibility (post over bare) along x through the shadow's tip doubles within 10% from a 0.25 m to a 0.5 m light. After the post moves at frame 1, the area map's `pixel_hash` and the frame's equal a clean process's |
| AC9 `#448.c63c10d9` | `ac9-sky-ambient.test.ts` | `ambient_top` white, `ambient_low` black, no lights or environment: a white diffuse unit sphere seen from above, the side and below; every pixel whose normal lies within 2° of up, horizontal or down reads π (1 + n_y) ÷ 2 within 1% of π. `ambient_ignores_normal` fails naming the normal up |
| AC10 `#448.0a91a3dd` | `ac10-contact-shadows.test.ts` | A 2 cm cube under a 30° sun, one cascade whose `shadow_far` is scaled from a first reading so its `texel_m` is 5 cm (checked within 10%): a 2 mm by 1 mm grid of floor points within 1 cm of the shadowed base edge at most 10% of the bare floor with `contact: {length: 0.3, samples: 16}` and at least 50% without; floor points 0.35 m to 0.5 m along the light unchanged within 0.5%; frame 4 played equals sought; contact on against off at 1080p, median `gpu_ms` up under 0.4 ms |
| AC11 `#448.b21c12c5` | `ac11-taste.test.ts` | Writes the four screenshots and the dusk recording's eleven frames (The taste call) and reads `TASTE.json`: absent or on other SHA-256s INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

## Assumed surfaces

The issue and design name the fields and behaviors; these calls and reports are this job's choices, the most natural
extensions of the base's `deep-gpu run` / `view3d`. The implementer provides exactly these.

1. **Fields as the design spells them**: Material `shadow: colored`; a `gpu.material@1` operator item whose `outputs`
   holds `shadow_filter` (a vec3), named by a material's `op`; `light.probe@1`'s `times` (`"10s"`, …) with `mix` by time;
   `light_inputs`' `time` (the index into `times`, as at the base) and `bakes: {<job ID>: [{inputs, grid}, …]}`, one per
   time; `environment: {from: <sha256>, mix: {to: <sha256>, by}}` with a channel at `items/<sky>/params/environment/mix/by`;
   `light.area@1` `shape: rect | disk` with `size` (a disk's diameter, as at the base); `light_policy.contact` and
   `light_policy.soft.method: pcss`; the sun's `cascades` and `shadow_far`.
2. **Illuminance from pixels**: a white matte floor (base color 1, roughness 1, specular level 0) under a look of tone map
   none at the exposure whose scale is 1/1,000 (`LUX_LOOK`); a linear-target pixel L gives π L × 1,000 lx per channel.
   AC3's file is the exception: it is the second blind redraft of that criterion, swapped in with the owner's approval
   (#4927). The `linear` target holds light before the look's exposure, at the base as now, so it reads lux = π L with
   `luxAt`'s scale at 1, and its calls carry a look that puts the 10,000 lx floor at 0.5 so the recolor's pixel hash sees
   the tint.
   Readings average 3 × 3 pixels around a world point projected through the pinhole the camera item names (447's
   `project`), except the penumbra profiles, which read one pixel each. Every lux fixture has a dark sky with no ambient and
   no environment, so only the named lights reach it.
3. **`environment: true` on `view3d`**: each frame's `environment` row gains `prefilters`, the number of cubes the
   environment's prefilter built that frame (lighting's, the mix's `to`, any background's), as the base's `env_builds`
   meter counts them.
4. **`timings: true`**: `passes_ms` names `scene3d.atmosphere_tables` on a frame that rebuilds the atmosphere's tables,
   `scene3d.probe_capture.<probe ID>` for each reflection capture that frame, and `scene3d.shadow_local.<light ID>` for each
   local shadow map drawn; a frame of a still scene after the first reports `passes_ms: {}`.
5. **`shadows: true`** (the base's): an area light's map row has `kind: "area"` and a `pixel_hash`.
6. **Refusals** come back as the reply's `code` with the base's shape; the reply's text names the field (`sun_from`), or the
   output and the material (`shadow_filter`, `glass_cast`).
7. **The perf lane** (`scripts/benchmark.mjs`, `benchmarks/budgets.json`): a task whose `initialReason` or `changeReason`
   names #448, timing the showpiece light against the merge base, valid by `validateBudgets` against the base's budgets
   (`BASE` in `helpers.ts`, pinned).
8. **Planted programs**, each reachable only through `deep-gpu run --planted <name>`; at the base every one is refused
   (`bad_input`):

| Name | The wrong program | Criterion |
|---|---|---|
| `colored_into_depth` | A colored part writes its depth into the map's own depth, as an opaque caster | AC3 |
| `colored_no_depth` | No colored depth target: every receiver in the map takes the transmittance product | AC3 |
| `colored_key_omits_color` | A map's key leaves out its colored casters' base color, alpha and transmission | AC3 |
| `shadow_filter_in_color_pass` | `shadow_filter` multiplies the part's color in the color pass, not its shadow transmittance | AC4 |
| `shadow_filter_unclamped` | `shadow_filter` multiplies the transmittance unclamped | AC4 |
| `mix_prefilter_blended_each_frame` | A mix prefilters one cube from the HDRs blended by `by`, every frame | AC5 |
| `area_light_as_point` | An area light shaded as a point at its centre of intensity Φ ÷ π along its normal | AC7 |
| `ambient_ignores_normal` | The sky's ambient adds π × mix(low, top, 0.5) whatever the normal | AC9 |

## Readings where the issue leaves a choice

- **"The floor's sunlit patch" and "the wall-shadowed value"** (AC1): the floor pixels whose point sees the sun through the
  window 0.2 m inside its frame; the wall-shadowed value is the same pixels with the window walled up, so fog and shafts
  along each view ray are alike. "Shafts above zero": the `shafts` target summed over the view.
- **"A box resting on the floor"** (AC1): a 0.4 × 0.02 × 0.4 m slab 0.05 m above the floor (resting), then 0.3 m, under the
  light's centre; a low camera reads the floor under it. A thin box, since a tall one's top edge sets the penumbra and the
  3 times can't hold for it.
- **"A floor point"'s indirect irradiance** (AC2): the base's `probe_points` `irradiance` at a floor pixel; "its two bakes"
  are the readings at 10 s and 40 s, the probe's own times.
- **"Either draw order"** (AC3): the panes' items and orders written A then B and B then A.
- **"A mask leaf … casts its cutoff shape untinted"** (AC3): a green leaf whose texture is opaque on one half and clear on
  the other; under it each point reads black or the sun's 10,000 lx in every channel.
- **"The cached map equals a clean render"** (AC3, AC8): the frame after the change, drawn in the same session, equals the
  changed document drawn first in a fresh process, by the frame's pixel hash (and AC8's area map's).
- **"0.1 m squares of the pane's own space"** (AC4): `position@1` takes `space: world` only at the base; the pane sits
  unrotated at the origin, so world x and z are the pane's own.
- **"Within 1 code value on linear targets"** (AC5): within 1/255 of linear value on the linear f32 target, the HDRs'
  radiances held between 0.15 and 0.85 at exposure scale 1.
- **"The reference Mac's display at the showpiece's render scale"** (AC6): the reference Mac (Mac15,12) panel's 2560 × 1664
  pixels, drawn at the showpiece class's own scale. "While moving": the camera walks every frame; frames 0 and 1 hold the
  first captures and builds and aren't timed against 10 ms.
- **"Compared with the merge base"** (AC6): the perf lane's task, as #1015 and #1017 read it; the absolute budgets are read
  here.
- **"A 1 m post under the rect light"** (AC8): offset 0.5 m from the light's nadir so its shadow falls clear of it; the
  penumbra is read along the shadow's tip, which the post's top edge casts.
- **"Floor pixels within 1 cm of the cube's shadowed base edge"** (AC10): floor points from 1.5 mm to 9.5 mm past the
  cube's far face from the sun, within its width; "unshadowed radiance" the same pixel without the cube.
- **"A recording of the dusk"** (AC11): the house from 10 s to 40 s at every third second as eleven PNG frames, with the
  environment crossfading from a dawn HDR to a dusk HDR by a channel on `by`.
- **The screenshots' place**: written to `docs/evidence/448/` at run time.

## The taste call

`ac11-taste.test.ts` writes, each a byte copy of the renderer's final target: `hall-glazed.png` (the hall with its window
glazed, EV 12 filmic), `colored-panes.png` (the two panes over the white floor), `caustic-checker.png` (the checker pane),
`house-dusk.png` (the house at 30 s) and `dusk-crossfade-10s.png` to `dusk-crossfade-40s.png`. The owner's answer is
recorded in `tests/acceptance/448/TASTE.json`:

```json
{"issue": 448, "criterion": "#448.b21c12c5", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"<file name>": sha256, … all fifteen}, "note"?: string}
```

## Fixtures

None on disk: every document, image and HDR is made in `helpers.ts` and the test files. The hall is #447's (10 × 4 × 12 m,
a 3 × 1.7 m south window, an 80,000 lx sun 35° up, height fog and shafts), glazed four ways. The house at dusk is #447's
house by day: its walls, windows, tables and lamp shades, a 30,000 lx sun setting from 30° to −5° and two lamps rising
from 0 to 800 lm between 10 s and 40 s, an irradiance probe over it baked at 10 s and 40 s, the camera inside. The
colored-shadow stage: a 6 × 6 m white floor, the sun straight down at 10,000 lx, a camera under the panes for the floor and
one above for the card. The castle at sunset is #447's keep, towers and wall with a gate and two reflection probes.
