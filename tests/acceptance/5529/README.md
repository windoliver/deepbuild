# Acceptance tests for #5529: a directional light as one native sun, with its lux, angular diameter and direction kept

Written first, by a job that never saw an implementation (none existed), from three sources: issue #5529 as edited
2026-12-12T07:59Z, the design sections it links, and the base commit `62cec8769d` (main, "Merge pull request #5559
…"). An earlier draft stood on `ea8ab22739` (#5539's PR #5541); this one moves to main, where `lights_cm` 1.1.0 is
published. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). One or two tests a criterion, each with its planted twin.

## What was read

- Issue #5529, its edit of 2026-12-12T07:59Z. Its Scope: use the recipe names of #5539, and for version comparisons
  apply that name migration to both documents, keeping their version numbers and inputs. Its three criteria are word
  for word those of its 07:48Z edit, so the IDs below hold for both.
- Issue #5539, live, for the names: the centimetre, +Z-up point and spot recipes ship as `lights_cm` 1.0.0; no
  compatibility aliases; neutral wording in tests.
- `node scripts/design-section.mjs --issue 5529`: Pack (a published version never changes; a familiar-names recipe
  states its conversions; an input it can't honor is refused by name, never dropped; "Migrating saved documents
  (#5539)": replace the pin's name and each recipe's prefix together and keep owner, version, suffix, inputs and item
  IDs), Units and axes (3D in metres, +Y up, front +Z; Euler angles R = Rz·Ry·Rx; lux for the sun), Light and the
  light policy (`illuminance: lx = 10,000` on the sun), Light policy: soft shadows (`angle: deg = 0.53` on
  `light.sun`, its apparent diameter).
- `docs/technical-design.md`: Criteria to tests, both ways; Wrong programs; Dogfooding.
- At the base, for call shapes only: `packs/lights_cm-1.0.0` and `packs/lights_cm-1.1.0` (#433, #5539, #5528),
  whose point and spot recipes map Location in cm with +X
  forward, +Y right and +Z up onto ours as (−Y, Z, X) ÷ 100; `crates/deep-canvas-scene3d` `scene.rs` (`light.sun@1`:
  a light shines along its local −Z, `illuminance` defaults to 10,000) and `light.rs` (`angle`, 0.53);
  `crates/deep-canvas/src/document/packs/{expand.rs,refused.rs,aliases.rs}` (an unknown param is refused at
  `items/<id>/params/<name>`; a recipe's `refuses`; an alias's `{target, conversion}`);
  `crates/deep-show/src/kinds_word.rs` (`deep_kinds {op: word}` answers `{state, target, conversion}`),
  `kinds/replies.rs` (`packs_listed`), `familiar.rs` (a twin of a pack's manifest, applied at install through the
  scenario's `planted`) and `modes.rs` (`lights_cameras` reads each evaluated light's `dir`); `tests/acceptance/433/`,
  `2054/`, `1634/`, `427/` and `1493/`.

Every expected value comes from the issue's criteria. The one exception is the old pins: "Old pins remain unchanged"
means each published version keeps expanding exactly as before. So `fixtures/sun.json` `old_pins.expanded` holds this
base's own expansion of the same two words under `lights_cm@1.0.0` and under `lights_cm@1.1.0`, recorded once from
this base's build of `deep-show`. The documents of that comparison already carry #5539's names:
`deepbuild/lights_cm@<version>` and `lights_cm.<recipe>@1`,
with the same version and inputs.

## The surface #5529 leaves open

These are this job's choices. Each is named once, in `SURFACE` in `helpers.ts`, and the implementer provides exactly
these:

1. **Folder and version.** The new recipe ships in `lights_cm`'s next minor, `deepbuild/lights_cm@1.2.0`, in
   `packs/lights_cm-1.2.0`, beside `packs/lights_cm-1.0.0` and `-1.1.0`, as `packs/scene_m-1.1.0` sits beside
   `scene_m-1.0.0`. `deepbuild/lights_cm@1.0.0` and `deepbuild/lights_cm@1.1.0` are the old pins.
2. **The recipe's kind:** `lights_cm.directional_light@1`, beside `lights_cm.point_light@1` and
   `lights_cm.spot_light@1`. Its alias is `DirectionalLight`, with `target` that kind and a `conversion` that names its
   units (lux and degrees).
3. **Inputs.** `Intensity` is in lux, with the issue's default of 10. `LightSourceAngle` is the diameter in degrees,
   with the issue's default of 0.5357. Both names are the issue's. `Rotation` is three numbers in degrees, `[Roll,
   Pitch, Yaw]`, in X, Y and Z order (the same order as `Location`), and it defaults to `[0, 0, 0]`. Each angle turns
   the light in the input convention: yaw +90° moves forward from the input's +X to its +Y, and pitch −90° moves it
   from +X to −Z. Together with `lights_cm`'s axis map, this gives the issue's directions.
4. **What the recipe expands to.** Exactly one `light.sun@1`. It holds `params.illuminance` in lx and `params.angle`
   in degrees, and no `power` and no `range`.
5. **Discovery:** `deep_kinds {op: "word", word: "DirectionalLight"}`, with the next minor installed. The answer is
   `state: "mapped"`, `target` the recipe, and a `conversion` text that names lux (`lux` or `lx`) and degrees (`°`,
   `deg` or `degrees`).
6. **The refusal:** an instance that writes `LightSourceSoftAngle` is refused at
   `items/<id>/params/LightSourceSoftAngle` (an issue or a notice, as #433's `refusalProblems` reads it), and nothing is
   drawn for it.
7. **Observation surfaces.** The expanded item is the `deep_show` reply's `expansions` row (#306). The evaluated
   direction is the `dir` of the one `what: "light", kind: "sun"` row that a `deep_show` call drawing the
   `lights_cameras` mode returns, with the document given. The lit side is `deep-gpu` view3d's linear and object-ID
   targets (#378), with the expanded sun drawn as expanded.
8. **The planted names.** These are scenario `planted` values of `deep-show run`, each reachable only there, the way
   `crates/deep-show/src/familiar.rs` applies #433's and #2054's to a pack's manifest at install:
   - `sun_axis_reversed`: the expanded sun travels toward the source, the opposite of the converted direction. It
     reads (0, 0, −1), (+1, 0, 0) and (0, +1, 0), and it lights the plates' back faces.
   - `sun_diameter_halved`: `angle` is LightSourceAngle ÷ 2, read as a half angle the way a spot's cone is. It reads
     0.4° and 0.26785°.
   - `sun_lux_as_lumens`: `illuminance` is Intensity × 4π, the lumens a point light of that many candela gives. It
     reads 150,796.45 lx and 125.66 lx.
   - `sun_soft_angle_dropped`: the directional recipe takes `LightSourceSoftAngle` as an input that no step reads,
     so it is accepted and dropped.
   - `old_pin_rewritten`: `lights_cm@1.0.0`'s point light, as installed, maps Location's Y onto our +X (its sign
     dropped), as if the published version were edited in place. `old_point` moves from (−2, 3, 1) to (2, 3, 1).

## Observations, criteria and twins

| Observation (judge in `helpers.ts`) | Criterion | Twin it fails | Twins it must pass |
|---|---|---|---|
| one `light.sun@1`, no `power` or `range` (`oneSun`) | AC1 | none (its wrong program is the base) | all three sun twins |
| the item's illuminance (`illuminance`) | AC1 | `sun_lux_as_lumens`, naming Intensity | `sun_diameter_halved`, `sun_axis_reversed` |
| the item's diameter (`diameter`) | AC1 | `sun_diameter_halved`, naming LightSourceAngle | `sun_lux_as_lumens`, `sun_axis_reversed` |
| the evaluated direction (`direction`) | AC2 | `sun_axis_reversed`, naming each case | `sun_lux_as_lumens`, `sun_diameter_halved` |
| the lit side of a matte plate (`litSide`) | AC2 | `sun_axis_reversed`, naming each plate | `sun_lux_as_lumens`, `sun_diameter_halved` |
| discovery (`discovery`) | AC3 | none (the base: no mapping) | `sun_soft_angle_dropped` |
| the refusal (`refusal`) | AC3 | `sun_soft_angle_dropped`, naming the word | none |
| the old pins (`oldPins`) | AC3 | `old_pin_rewritten`, naming `old_point` pinned at 1.0.0 | none |

Each of the issue's three twins fails its own observation and passes the others. The reversed axis is aimed at both
of AC2's observations, because the issue's own first paragraph says a reversed direction lights the wrong side.

A missing observation is BLOCKED, never a pass. The test fails with a message that starts `BLOCKED:` and says what
is missing. Missing means any of these: no next minor in `packs/`, a revision that isn't presented, no expansion
row, no single sun to read, no evaluated sun row, or no plate under the pixels read.

## The tests

- `item.test.ts`, AC1 #5529.789692a6:
  - Intensity 12,000 with LightSourceAngle 0.8°, and both omitted, each expand to one `light.sun@1` of 12,000 lx
    and 0.8°, or 10 lx and 0.5357°, within 0.0001, with no `power` or `range`.
  - `sun_lux_as_lumens` fails the illuminance and passes the rest.
  - `sun_diameter_halved` fails the diameter and passes the rest.
  - An unwritten `illuminance` or `angle` is read as the sun's own default (10,000 lx, 0.53°), which fails both cases.
- `direction.test.ts`, AC2 #5529.381e8eac:
  - Each of three words, one per document, travels +Z at identity, −X at yaw +90° and −Y at pitch −90°, within
    0.00001 per component.
  - The written sun at identity (travelling +Z) lights two white matte slabs. Their faces toward the source are 2 m
    and 20 m along the light, and each must read above 1e-5 linear. The 2 m slab's back face, seen from behind,
    must read at most 1e-5. The sky is black with no ambient light.
  - `sun_axis_reversed` fails both observations and passes the item.
- `discovery.test.ts`, AC3 #5529.48604e5e:
  - Discovery lists the mapping and units, and `LightSourceSoftAngle` is refused by name. `sun_soft_angle_dropped`
    fails the refusal and passes discovery.
  - With all three versions installed, a document pinned to `lights_cm@1.0.0` and one pinned to `lights_cm@1.1.0`
    each expand their point and spot light exactly as at the base (#2054's `expansionText`). `old_pin_rewritten`
    fails it.

## Run them

```sh
scripts/lease npm ci   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5529 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5529/tsconfig.json
```

Every file builds `deep-show` in the `full` set through #433's `useShow`. `item.test.ts` and `direction.test.ts` also
build `deep-gpu` through #1634's `useGpu`, and draw on this Mac's Metal device; off macOS those tests are
INCONCLUSIVE. Because of that the folder runs alone, as `lane.json` says. The suite imports the helpers of #433,
#1634 and #2054 instead of copying them.

## Surfaces checked at the base, outside the suite

Probe scripts were run once on builds of the earlier base `ea8ab22739`, and the `deep-show` ones again on this
base's build, which also recorded both old pins. They are not part of the suite:

- `scene_m` 1.0.0 and 1.1.0 can be installed in one scenario, and each document expands under its own pin.
- `deep_kinds` word `PointLight` answers `{state: "mapped", target: "lights_cm.point_light@1", conversion, pack}`.
- `lights_cameras` with the document given, for a hand-written `light.sun@1`:
  - at `rot [0, 180, 0]` it reads `dir` (0, 0, 1) to 1e-16;
  - at `rot [−90, 0, 0]` it reads (0, −1, 0).
- This suite's two views of the plates, under a hand-written sun of 12,000 lx:
  - travelling +Z, both faces toward the source read 3,818 linear (12,000 ÷ π), and the back face reads 0;
  - travelling −Z, the faces read 0 and the back face reads 3,818.

## The base run

`BASE-FAILURE.txt` holds the run at `62cec8769d`. Both binaries built and the suite typechecks. All 9 tests report
BLOCKED and none passes: the base has no `packs/lights_cm-1.2.0`, so none of the observations can be made.
