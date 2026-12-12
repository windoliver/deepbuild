# Acceptance tests for #5527: one spot light cone for beam width and lumen conversion

A blind redraft, at base commit `5a2aa8ea13` ("Merge pull request #5505 …"), of the first draft written at
`e8ff7493e6` (commit `45c6d659c7`). Written from issue #5527 as it reads now (its scope, three acceptance criteria and
proof paragraph), issue #5539, the design sections #5527 links, this base, and the first draft's own files, by a job
that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding). Lean: one or two tests per criterion, plus exactly the two planted
wrong programs the proof names.

## Why a redraft

The first draft took lights_cm 1.1.0 as the fix's version and 1.0.0 as the one old pin. Since then #5528 published
lights_cm 1.1.0 on main (the range from `AttenuationRadius`), so at this base 1.1.0 is a published version that must
stay stable and the next version is 1.2.0. What changed against the first draft, and nothing else:

- The fix's version: `packs/lights_cm-1.2.0`, named `deepbuild/lights_cm@1.2.0` (was 1.1.0).
- The old pins: 1.0.0 and 1.1.0, every lights_cm version published at this base (was 1.0.0 alone). Each pinned
  document has its own instance, `lm_40_20_at_1_0_0` and `lm_40_20_at_1_1_0`, so a failure names its version.
- The old pins' expansion, recomputed from this base's two spot recipes: both narrow the inner angle to the outer and
  convert lumens over the outer as written, so 100 lm at 40°/20° gives 20°, 20° and 3,316.34 lm on each; the same
  figures as before. 1.1.0 also writes a range (10 m when `AttenuationRadius` is unwritten), which no criterion here
  reads.
- The twins rewrite 1.2.0's spot recipe, and their expected expansion is the one 1.0.0 and 1.1.0 give.
- This README: the base's names after #5539, and the reference's words for what the first draft named by product.

The criteria, the issue's values, the tolerances, the planted names, the judges and the BLOCKED rule are the first
draft's.

## What was read

- Issue #5527, live, and issue #5539, which its scope points to for the recipe names ("Use the recipe names in #5539";
  its first criterion: the centimetre, +Z-up point and spot recipes "ship as lights_cm 1.0.0").
- `docs/canvas-primitives.md`: Pack, Recipe, and Light and the light policy, each printed with
  `node scripts/design-section.mjs docs/canvas-primitives.md#<anchor>` (`--issue 5527` is BLOCKED at this base, since
  the issue is closed and the script reads open issues only). A published version never changes; a document names
  `pack@version`; an input a recipe can't honor is refused by name; `light.spot@1`'s `inner` and `outer` are half
  angles from the cone's axis, and a spot's `power` counts the whole sphere, lm = 4π × cd.
- The first draft's files under `tests/acceptance/5527/` at `45c6d659c7`, and nothing else from that commit.
- At this base, for call shapes and the current rule only: `tests/acceptance/433/helpers.ts` (`useShow`, `useDir`,
  `scenario`, `runShow`, `sceneDoc`, `show`, `derivedOf`, `oneOfKind`, `paramOf`, `refusalProblems`, `none`,
  `failsNaming`); `tests/acceptance/5528/helpers.ts` (one scenario installing two lights_cm versions);
  `packs/lights_cm-1.0.0` and `packs/lights_cm-1.1.0` (manifests and spot recipes); `crates/deep-show/src/familiar.rs`
  and `crates/deep-show/src/packs.rs` (a scenario `planted` value rewrites a pack's manifest at install);
  `scripts/proof-change.mjs` (`criterionId`).

## What the base already does, which these tests don't credit

The base ships the centimetre spot recipe as `lights_cm.spot_light@1` in `packs/lights_cm-1.0.0` (#5539) and
`packs/lights_cm-1.1.0` (#5528). In both, an inner angle of 40° and an outer of 20° narrow the inner angle to 20°, and
100 cone lumens are converted over the 20° cone: 3,316.34 whole-sphere lumens. Both refuse an `IntensityUnits` outside
Candelas and Lumens, as a choice outside its options. There is no `packs/lights_cm-1.2.0`, and neither planted name
below is known to `deep-show`.

## Run them

```sh
scripts/lease npm ci            # once, if node_modules is missing
scripts/lease cargo build --locked --bin deep-show --no-default-features --features full
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5527 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5527/tsconfig.json
```

Every file builds `deep-show` in the `full` set through #433's `useShow` (`cargo build --locked --bin deep-show
--no-default-features --features full`, a no-op after the lease build), so the folder runs alone: `lane.json` says
so. The tests import #433's helpers rather than copying them; vitest and Node built-ins only. Each test writes into its
own temporary folder and deletes it. Nothing is timed.

## The surface

The issue names the recipe (`lights_cm.spot_light@1`, after #5539), the values and the two wrong programs, but no
folder, version string or planted name. These are this job's choices, the plainest beside #5539's and #5528's names;
`helpers.ts` holds each name once, in `PACK_NEXT`, `PACKS_PINNED`, `SPOT_RECIPE`, `ShowPlanted` and `UNMAPPED_UNIT`.
The implementer provides exactly these.

1. **The pack's next minor**: `packs/lights_cm-1.2.0`, a new folder beside `packs/lights_cm-1.0.0` and
   `packs/lights_cm-1.1.0` (a published version never changes, and AC3 keeps reading both). Its `pack.json` has
   `"name": "lights_cm"` and `"version": "1.2.0"` and lists the spot recipe under `"lights_cm.spot_light@1"`. It is
   installed as `{id: "deepbuild/lights_cm", dir: "<repo>/packs/lights_cm-1.2.0"}` in the scenario's `packs`, and a
   document names it `"deepbuild/lights_cm@1.2.0"`. The spot recipe keeps its kind and its inputs (1.1.0's: `Location`,
   `Intensity`, `IntensityUnits`, `InnerConeAngle`, `OuterConeAngle`, `AttenuationRadius`,
   `bUseInverseSquaredFalloff`) and their limits, and expands to one `light.spot@1` whose `params` carry `inner`,
   `outer` and `power` as numbers. The tests write none of 1.1.0's two range inputs, so they take their defaults.
2. **1.0.0 and 1.1.0**: the base's `packs/lights_cm-1.0.0` and `packs/lights_cm-1.1.0`, each installed as
   `{id: "deepbuild/lights_cm", dir: "<repo>/packs/lights_cm-<version>"}` and named `"deepbuild/lights_cm@<version>"`,
   expanding as the base's do.
3. **`deep-show run`'s scenario `planted`**, each a twin of lights_cm 1.2.0's spot recipe applied to its manifest at
   install, as `crates/deep-show/src/familiar.rs` applies #433's, #2054's and #5528's, reachable only there:

| Value | The wrong program | Criterion |
|---|---|---|
| `spot_inner_shrunk` | Shrinks the inner angle, as 1.0.0 and 1.1.0 do: `inner` is `min(InnerConeAngle, OuterConeAngle)`, `outer` is `OuterConeAngle` as written, and lumens are converted over that outer. 100 lm at 40°/20° gives 20°, 20° and 3,316.34 lm; 10 cd at 40°/20° gives 20°, 20° and 40π lm. Everything else as shipped | AC1, AC2 |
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
- 1.0.0 and 1.1.0 at 40°/20°: inner 20°, outer 20°, 200 ÷ (1 − cos 20°) = 3,316.3437 lm.

Tolerances, from AC1: 0.0001° on each angle and 0.02 lm on power, used for every observation here.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed
(`scripts/proof-change.mjs: criterionId`), recomputed from the live issue; unchanged since the first draft. Each
test's name starts with `AC<n> #5527.<id>`.

| Criterion | Tests |
|---|---|
| AC1 `#5527.f02db59e`: 100 lm at 40°/20° and at 40°/40° → 40°, 40.057296°, 852.52 lm | `cone.test.ts` (3). The first: `lm_40_20` and `lm_40_40` in one 1.2.0 document, each one `light.spot@1` whose `inner`, `outer` and `power` match. The second, under `spot_inner_shrunk`: `lm_40_20` expands to 20°, 20°, 3,316.34 lm and the judge fails naming `lm_40_20 inner`. The third, under `spot_power_raw_outer`: `lm_40_20` expands to 40°, 40.057296°, 3,316.34 lm and the judge fails naming `lm_40_20 power`, with no failure on an angle |
| AC2 `#5527.8892f104`: 10°/60° → 10°, 60°, 400 lm; 10 cd keeps 40π lm on both cone pairs; the beam uses the effective angles | `beam.test.ts` (2). The first: `lm_10_60`, `cd_40_20` and `cd_10_60` in one 1.2.0 document; the candela spots on 40°/40.057296° and 10°/60°. The second, under `spot_inner_shrunk`: `cd_40_20` keeps 40π lm on a 20° beam and the judge fails naming `cd_40_20 inner` |
| AC3 `#5527.0d2cacd0`: the recipe states how the angles interact; a pinned document expands as before; a unit outside the mapped set is refused by name | `pins.test.ts` (2). The first reads 1.2.0's spot recipe file. The second shows a 1.2.0 document holding `unit_unmapped` (`IntensityUnits: "Unitless"`), which must hold an issue or notice at `items/unit_unmapped/params/IntensityUnits` and draw nothing, and one document pinned to each of 1.0.0 and 1.1.0 (`lm_40_20_at_1_0_0`, `lm_40_20_at_1_1_0` → 20°, 20°, 3,316.34 lm) |

Proof paragraph: the expansions are read as #433's suite reads them; the values are derived from the cone's solid
angle; each planted twin fails on its own observation (the shrunk inner angle on `inner`, the raw outer on `power`);
an instance with no expansion fails with a message starting `BLOCKED:`, as does a missing pack folder, never a pass.

## Readings where the issue leaves a choice

- **"Use the recipe names in #5539"**: the recipe kind is `lights_cm.spot_light@1` (the issue's own words), its pack
  `deepbuild/lights_cm`, its folders `packs/lights_cm-<version>`.
- **Which version carries the fix**: the issue says to update the versioned recipe and keep existing pins stable, and
  names no version. This draft takes the pack's next minor at this base, 1.2.0, a fixed folder name as the first draft
  fixed 1.1.0. If another lights_cm version lands on main before #5527's, 1.2.0 is no longer the next one and this
  suite needs another redraft.
- **"A document pinned to 1.0.0 expands as before"** with **"Keep existing pins stable"**: every lights_cm version
  published at this base, 1.0.0 and 1.1.0, each read on its own document. "As before" is what each base recipe gives
  for the same inputs: 20°, 20° and 3,316.34 lm, the issue's own figures for the narrowed rule. Only `inner`, `outer`
  and `power` are read.
- **"The expanded spot"**: the one `light.spot@1` derived item of the instance's `expansions` row in the `deep_show`
  reply, read with #433's `oneOfKind` and `paramOf`; its `params.inner`, `params.outer` and `params.power`. A param that
  isn't a number fails.
- **"Both cone pairs"** (AC2): AC1's 40°/20° and AC2's 10°/60°, each at 10 cd. **"The beam still uses the effective
  angles"**: those candela spots carry the same effective `inner` and `outer` as the lumen spots, 40°/40.057296° and
  10°/60°.
- **"The recipe states how the two angles interact"**: the spot recipe's `description` and its inputs' `about` texts
  in `packs/lights_cm-1.2.0` together name `InnerConeAngle`, `OuterConeAngle` and the gap `0.001` (the issue's minimum
  gap of 0.001 radians). The base's 1.0.0 and 1.1.0 texts name none of the three.
- **"A source unit outside the mapped set"**: `IntensityUnits` written as `Unitless`, one of the reference's light
  units the recipe doesn't map. **"Refused by name"**: an entry of the reply's `issues` or `notices` at
  `items/<id>/params/IntensityUnits`, and nothing drawn for the instance, as #433's `refusalProblems` reads it.
- **"Missing expansions are BLOCKED"**: an instance with no `expansions` row, or a pack folder that isn't there, throws
  an error whose message starts `BLOCKED:`. An instance that expands, but not to exactly one `light.spot@1`, fails.

## Not tested, because no criterion asks

The point light recipe; `Location`'s centimetre and +Z-up conversion (unchanged, #433's suite and #5539's hold it);
1.1.0's range inputs and the range the spot carries (#5528's suite holds them); the reference's 89° caps on both
angles (the inputs stop at 80°); an inner angle of 0; a rendered frame (the issue says none was drawn); the alias's
stated conversion text in `pack.json`. The implementer owes these a mapping or a note (AGENTS.md: review requirement →
change → proof).
