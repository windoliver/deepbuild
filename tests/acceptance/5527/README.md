# Acceptance tests for #5527: one spot light cone for beam width and lumen conversion

Written first, from issue #5527 (its scope, three acceptance criteria and proof paragraph), the design sections it
links, and base commit `e8ff7493e6` ("Merge pull request #5520 …"; the worktree was checked out at `b12478e071`, whose
one change over it is a line of `scripts/lanes.mjs`), by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one or two tests per criterion, plus exactly the two planted wrong programs the proof names.

## What was read

- Issue #5527, live, and issue #5539, which its scope points to for the recipe names ("Use the recipe names in #5539";
  its first criterion: the centimetre, +Z-up point and spot recipes "ship as lights_cm 1.0.0", with folders, manifest
  names, recipe IDs and full document pins agreeing).
- `docs/canvas-primitives.md` (`node scripts/design-section.mjs --issue 5527`): Pack (a published version never
  changes; a document names `pack@version`; an input a recipe can't honor is refused by name), Recipe (inputs, `let`,
  `steps`; expanded at check into derived items), Light and the light policy (`light.spot@1`: `inner` and `outer` are
  half angles from the cone's axis; a spot's `power` counts the whole sphere, lm = 4π × cd).
- At the base, for call shapes only: `tests/acceptance/433/` (helpers `useShow`, `useDir`, `scenario`, `runShow`,
  `sceneDoc`, `show`, `derivedOf`, `oneOfKind`, `paramOf`, `refusalProblems`, `none`, `failsNaming`; its README's
  surface and planted programs); `tests/acceptance/2054/` (a familiar-names pack's next version with planted twins);
  `packs/unreal-1.0.0/spot_light@1.json` (the current rule: `inner` is `min(InnerConeAngle, OuterConeAngle)`, `outer`
  is `OuterConeAngle` as written, and lumens become `Intensity × 2 ÷ (1 − cos OuterConeAngle)`);
  `crates/deep-show/src/familiar.rs` (a scenario `planted` value installs a twin of a pack's manifest);
  `crates/deep-canvas/src/document/packs/inputs.rs` (a choice outside its options is a fault at
  `items/<id>/params/<name>`); `crates/deep-canvas-scene3d/src/light.rs` (the native spot clamps `inner` to `outer`, so
  an outer wider than the inner by 0.001 rad is drawn as given); `scripts/proof-change.mjs` (`criterionId`).

## What the base already does, which these tests don't credit

The base ships the centimetre spot recipe as `unreal.spot_light@1` in `packs/unreal-1.0.0`. With an inner angle of 40°
and an outer of 20° it narrows the inner angle to 20° and converts 100 cone lumens over the 20° cone: 3,316.34
whole-sphere lumens. It already refuses an `IntensityUnits` outside Candelas and Lumens, as a choice outside its
options. There is no `packs/lights_cm-1.0.0` or `packs/lights_cm-1.1.0`, and neither planted name below is known to
`deep-show`.

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/5527 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5527/tsconfig.json
```

Every file builds `deep-show` in the `full` set through #433's `useShow` (`cargo build --locked --bin deep-show
--no-default-features --features full`), so the folder runs alone: `lane.json` says so. The tests import #433's
helpers rather than copying them; vitest and Node built-ins only. Each test writes into its own temporary folder and
deletes it. Nothing is timed.

## The surface

The issue names the recipe (`lights_cm.spot_light@1`, after #5539), the values and the two wrong programs, but no
folder, version string or planted name. These are this job's choices, the plainest beside #5539's names;
`helpers.ts` holds each name once, in `PACK_NEXT`, `PACK_PINNED`, `SPOT_RECIPE`, `ShowPlanted` and `UNMAPPED_UNIT`.
The implementer provides exactly these.

1. **The pack's next minor**: `packs/lights_cm-1.1.0`, a new folder beside #5539's `packs/lights_cm-1.0.0` (a
   published version never changes, and AC3 keeps reading 1.0.0). Its `pack.json` has `"name": "lights_cm"` and
   `"version": "1.1.0"` and lists the spot recipe under `"lights_cm.spot_light@1"`. It is installed as
   `{id: "deepbuild/lights_cm", dir: "<repo>/packs/lights_cm-1.1.0"}` in the scenario's `packs`, and a document names
   it `"deepbuild/lights_cm@1.1.0"`. The spot recipe keeps its kind and its inputs (`Location`, `Intensity`,
   `IntensityUnits`, `InnerConeAngle`, `OuterConeAngle`) and their limits, and expands to one `light.spot@1` whose
   `params` carry `inner`, `outer` and `power` as numbers.
2. **1.0.0**: #5539's `packs/lights_cm-1.0.0`, installed as `{id: "deepbuild/lights_cm", dir:
   "<repo>/packs/lights_cm-1.0.0"}` and named `"deepbuild/lights_cm@1.0.0"`, expanding as the base's 1.0.0 does.
3. **`deep-show run`'s scenario `planted`**, each a twin of lights_cm 1.1.0's spot recipe applied to its manifest at
   install, as `crates/deep-show/src/familiar.rs` applies #433's and #2054's, reachable only there; 1.0.0 untouched:

| Value | The wrong program | Criterion |
|---|---|---|
| `spot_inner_shrunk` | Shrinks the inner angle, as 1.0.0 does: `inner` is `min(InnerConeAngle, OuterConeAngle)`, `outer` is `OuterConeAngle` as written, and lumens are converted over that outer. 100 lm at 40°/20° gives 20°, 20° and 3,316.34 lm; 10 cd at 40°/20° gives 20°, 20° and 40π lm. Everything else as shipped | AC1, AC2 |
| `spot_power_raw_outer` | Corrects the angles (inner as written, outer widened to at least the inner plus 0.001 rad) but converts lumens over `OuterConeAngle` as written. 100 lm at 40°/20° gives 40°, 40.057296° and 3,316.34 lm. Everything else as shipped | AC1 |

## Where the expected values come from

`reference.ts` derives every value from the cone's solid angle, Ω(θ) = 2π(1 − cos θ) for a half angle θ: lumens over
the cone are Φ ÷ Ω(θ) candela, and our whole-sphere power is 4π candela, so 100 lm over the effective outer cone is
100 × 4π ÷ Ω(θ) = 200 ÷ (1 − cos θ); candela are 4π × cd whatever the cone. The effective outer angle is
max(outer, inner + 0.001 rad). Each test that checks values first asserts that this derivation gives the issue's
stated figures within the tolerances (`referenceDisagreements`), then judges the expansion against the derivation:

- 40°/20° and 40°/40°: outer 40° + 0.001 rad = 40.0572958°, 200 ÷ (1 − cos 40.0572958°) = 852.5195 lm.
- 10°/60°: 200 ÷ (1 − cos 60°) = 400 lm.
- 10 cd: 4π × 10 = 125.66371 lm (40π).
- 1.0.0 at 40°/20°: inner 20°, outer 20°, 200 ÷ (1 − cos 20°) = 3,316.3437 lm.

Tolerances, from AC1: 0.0001° on each angle and 0.02 lm on power, used for every observation here.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed
(`scripts/proof-change.mjs: criterionId`), recomputed from the live issue. Each test's name starts with `AC<n>
#5527.<id>`.

| Criterion | Tests |
|---|---|
| AC1 `#5527.f02db59e`: 100 lm at 40°/20° and at 40°/40° → 40°, 40.057296°, 852.52 lm | `cone.test.ts` (3). The first: `lm_40_20` and `lm_40_40` in one 1.1.0 document, each one `light.spot@1` whose `inner`, `outer` and `power` match. The second, under `spot_inner_shrunk`: `lm_40_20` expands to 20°, 20°, 3,316.34 lm and the judge fails naming `lm_40_20 inner`. The third, under `spot_power_raw_outer`: `lm_40_20` expands to 40°, 40.057296°, 3,316.34 lm and the judge fails naming `lm_40_20 power`, with no failure on an angle |
| AC2 `#5527.8892f104`: 10°/60° → 10°, 60°, 400 lm; 10 cd keeps 40π lm on both cone pairs; the beam uses the effective angles | `beam.test.ts` (2). The first: `lm_10_60`, `cd_40_20` and `cd_10_60` in one 1.1.0 document; the candela spots on 40°/40.057296° and 10°/60°. The second, under `spot_inner_shrunk`: `cd_40_20` keeps 40π lm on a 20° beam and the judge fails naming `cd_40_20 inner` |
| AC3 `#5527.0d2cacd0`: the recipe states how the angles interact; a 1.0.0 document expands as before; a unit outside the mapped set is refused by name | `pins.test.ts` (2). The first reads 1.1.0's spot recipe file. The second shows a 1.0.0 document (`lm_40_20` → 20°, 20°, 3,316.34 lm) and a 1.1.0 document holding `unit_unmapped` (`IntensityUnits: "Unitless"`), which must hold an issue or notice at `items/unit_unmapped/params/IntensityUnits` and draw nothing |

Proof paragraph: the expansions are read as #433's suite reads them; the values are derived from the cone's solid
angle; each planted twin fails on its own observation (the shrunk inner angle on `inner`, the raw outer on `power`);
an instance with no expansion fails with a message starting `BLOCKED:`, as does a missing pack folder, never a pass.

## Readings where the issue leaves a choice

- **"Use the recipe names in #5539"**: the recipe kind is `lights_cm.spot_light@1` (the issue's own words), its pack
  `deepbuild/lights_cm`, its folders `packs/lights_cm-<version>`. The fix ships as that pack's next minor, 1.1.0; 1.0.0
  is #5539's rename of the base's 1.0.0 with its inputs and expansion unchanged. If #5539 isn't on main when this lands,
  every test here is BLOCKED.
- **"The expanded spot"**: the one `light.spot@1` derived item of the instance's `expansions` row in the `deep_show`
  reply, read with #433's `oneOfKind` and `paramOf`; its `params.inner`, `params.outer` and `params.power`. A param that
  isn't a number fails.
- **"Both cone pairs"** (AC2): AC1's 40°/20° and AC2's 10°/60°, each at 10 cd. **"The beam still uses the effective
  angles"**: those candela spots carry the same effective `inner` and `outer` as the lumen spots, 40°/40.057296° and
  10°/60°.
- **"The recipe states how the two angles interact"**: the spot recipe's `description` and its inputs' `about` texts
  in `packs/lights_cm-1.1.0` together name `InnerConeAngle`, `OuterConeAngle` and the gap `0.001` (the issue's minimum
  gap of 0.001 radians). The base's 1.0.0 text names none of the three.
- **"Expands as before"**: what the base's 1.0.0 rule gives for the same inputs, 20°, 20° and 3,316.34 lm, the issue's
  own figures for it.
- **"A source unit outside the mapped set"**: `IntensityUnits` written as `Unitless`, one of the engine's light units
  the recipe doesn't map. **"Refused by name"**: an entry of the reply's `issues` or `notices` at
  `items/<id>/params/IntensityUnits`, and nothing drawn for the instance, as #433's `refusalProblems` reads it.
- **"Missing expansions are BLOCKED"**: an instance with no `expansions` row, or a pack folder that isn't there, throws
  an error whose message starts `BLOCKED:`. An instance that expands, but not to exactly one `light.spot@1`, fails.

## Not tested, because no criterion asks

The point light recipe; `Location`'s centimetre and +Z-up conversion (unchanged, #433's suite and #5539's hold it);
the engine's 89° caps on both angles (the inputs stop at 80°); an inner angle of 0; a rendered frame (the issue says
none was drawn); the alias's stated conversion text in `pack.json`. The implementer owes these a mapping or a note
(AGENTS.md: review requirement → change → proof).
