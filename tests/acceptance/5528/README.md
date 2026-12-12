# Acceptance tests for #5528: PointLight and SpotLight keep their authored AttenuationRadius as our range

Written first, from issue #5528 (its scope, three criteria and Proof, read live on 2026-12-12), the design sections it
links and the base, by a job that never saw an implementation; none existed. The first draft was written at
`b12478e071`. It was redrafted blind at main `03c1b063e0`, after #5539 renamed the pack these words live in to
`lights_cm` and asked for neutral names in tests. The criteria, assertions, expected values and twin names didn't
change; only the pack's name, the labels and this README did. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #5528, live, and `node scripts/design-section.mjs --issue 5528`: Pack (a published version never changes; a
  familiar-names recipe states its conversions, takes the reference's own defaults, and refuses by name an input it
  can't honor; "Migrating saved documents (#5539)": point and spot lights in centimetres with +Z up use `lights_cm`),
  Recipe (`inputs` with `about`, `description`, `unmapped()`), Units and axes (3D in metres, +Y up) and Light and the
  light policy (`range: m = auto`, √(power ÷ (4π × cut)) with the cut set by the exposure; "a range given in metres is
  kept as given"; `radius: m = 0.05`; a spot's `power` counts the whole sphere; the window `(1 − (d ÷ range)⁴)²`
  "reaches 0 at `range`").
- At the base, for call shapes only: `packs/lights_cm-1.0.0` (its `pack.json` aliases and the two recipes),
  `packs/scene_m-1.1.0` (how a next minor sits beside 1.0.0), `crates/deep-show/src/familiar.rs` (the manifest twins,
  `range_word_dropped`) and `packs.rs` (`install`, `rows_reply`), `crates/deep-canvas-scene3d/src/light.rs`
  (`range_cut`, `follow_exposure`, `auto_range`, the 0.05 m radius), `scripts/proof-change.mjs` (`criterionId`),
  `scripts/lanes.mjs` (a lane file's `why`), and the suites `tests/acceptance/433/`, `2054/`,
  `2054-redraft-planted-2/` (and its README on the census trap) and `1634/`, whose helpers these tests import.

## Run them

```sh
npm ci   # once, if node_modules is missing
node scripts/throttle.mjs test --wait 60 -- env CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/5528 --no-file-parallelism --testTimeout=600000 --reporter=default
node node_modules/typescript/bin/tsc -p tests/acceptance/5528/tsconfig.json
```

`range`, `exposure` and `refusals` build `deep-show` (the `full` set) through #433's `useShow`; `exposure` also builds
`deep-gpu` through #1634's `useGpu` and draws on Metal, so the folder runs alone (`lane.json`, `shared: the GPU`).
`recipe-docs` reads JSON only. Nothing is timed. `--reporter=default` prints the record lines of passing tests too;
vitest's agent reporter, chosen by itself under a coding agent, hides them.

The drawn readings count on a reference Mac, as #1634's and #2054's do: anywhere else that test fails with a message
starting `INCONCLUSIVE:`, never passing. A reference Mac is one whose model, chip and memory match an entry of
`scripts/benchmark.mjs`'s `references`, read through its own `fingerprint()` in a child process (#1634's `lane`).
#1634's `offReferenceMac` isn't used: it calls `judgeLimit` with no `idle` readings, which the judge now requires
(#4609), so at this base it reports every machine, a reference Mac included, as off the list. A light that the frame
doesn't let the test observe (no light expanded, no linear or object-ID target, or the receiver not under the read
pixels) fails with a message starting `BLOCKED:`, never passing.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, whitespace collapsed, from the live issue.

| Criterion | File | Tests |
|---|---|---|
| AC1 `#5528.f0686038` (600 cm → 6 m, omitted → 10 m, within 0.000001 m; emitting radius unchanged; 800 lm kept; 100 lm spot at 60°/0° → 400 lm) | `range.test.ts` | 1 + 3 twins. The first expands `point_600`, `point_omitted`, `spot_600` and `spot_omitted` in one revision: each is one light of its kind with `params.range` 6 or 10 within 1e-6 m, an emitting radius of 0.05 m, and `params.power` 800 or 400 within 1e-9 relative. Then one test per planted twin |
| AC2 `#5528.2606b167` (two exposures one stop apart: zero at 6 m, positive on axis at 3 m; documentation explains the cutoff and its default without promising an identical curve) | `exposure.test.ts`, `recipe-docs.test.ts` | `exposure`: 1 + 3 twins. The first draws the expanded `point_600` and `spot_600` over a white receiver at 3 m and one at 6 m, at EV100 5.7635 and 6.7635; each 6 m reading is zero and each 3 m reading positive. Then one test per planted twin. `recipe-docs`: 1, on both recipes' text |
| AC3 `#5528.23a8cf6e` (a negative distance and inverse-square off each refused naming the input; 1.0.0 pins keep automatic range) | `refusals.test.ts` | 1. Four revisions, each one word alone: `AttenuationRadius: -600` and `bUseInverseSquaredFalloff: false` on PointLight and on SpotLight, each refused at `items/<id>/params/<input>` with nothing drawn (#433's `refusalProblems`). A fifth revision pins `deepbuild/lights_cm@1.0.0`, with both versions installed: its PointLight and SpotLight each expand to a light that names no `range` |

Proof line: the expanded items are AC1's first test and AC3's; the isolated direct contribution on a white receiver
with no ambient light is AC2's draw; the three twins are AC1's and AC2's planted tests. "Record the expanded range for
each case": every test that expands a light prints one line per light, its kind, range (or `automatic`), radius and
power, and the draw prints each receiver's reading.

## The surface the implementer provides

The issue names the values and the wrong programs but no folder, input name, planted name or reading. These are this
job's choices, each the plainest beside the base's surfaces. `helpers.ts` holds each name once.

1. **The version under test is the newest `packs/lights_cm-<x.y.z>` folder** by semver, which must be newer than
   `lights_cm-1.0.0`; no number is written in the tests, because #5527 and #5529 add versions of this pack too. Its
   `pack.json` has `"name": "lights_cm"` and `"version": "<x.y.z>"`; it is installed as
   `{id: "deepbuild/lights_cm", dir}` and a document names it `deepbuild/lights_cm@<x.y.z>`. The tests take each
   recipe's kind from its `aliases.PointLight.target` and `aliases.SpotLight.target` (in 1.0.0,
   `lights_cm.point_light@1` and `lights_cm.spot_light@1`), and each expands to one `light.point@1` or
   `light.spot@1`. `packs/lights_cm-1.0.0` stays as it is; AC3 installs it beside the newest. The pack's name is
   `PACK_NAME` in `helpers.ts`.
2. **`AttenuationRadius`**, the reference's own word, a number in cm on both recipes. It maps onto the light's
   `params.range` in metres (÷ 100). Omitted, it takes the reference's default of 1000 cm, a range of 10 m. A negative
   value is refused at `items/<id>/params/AttenuationRadius` (an issue or a notice there), and the instance is not
   drawn. The light's emitting radius stays the light's own: `params.radius` absent or 0.05. The rest of each recipe is
   as in 1.0.0; the tests write `Location: [0, 0, 150]`, `IntensityUnits: "Lumens"`, `Intensity` 800 on the point and
   100 on the spot with `OuterConeAngle: 60`, `InnerConeAngle: 0`.
3. **`bUseInverseSquaredFalloff`**, the reference's own word. Written `false`, it is refused at
   `items/<id>/params/bUseInverseSquaredFalloff`, with nothing drawn. The tests never write `true`, so whether `true`
   is accepted is left to the implementer.
4. **The recipe documentation** is each recipe's `description` joined with its `AttenuationRadius` input's `about`.
   That text must name our `range`, explain the cutoff with the word `cutoff`, `cut off` or `zero`, and give the
   default as `1000 cm`, `1,000 cm` or `10 m`. No sentence of it may pair `identical`, `same`, `exact…` or `match…`
   with `falloff` or `curve` within 60 characters unless the sentence also holds `not`, `n't`, `never`, `no` or
   `differ…`: that counts as promising an identical falloff curve.
5. **`deep-show run`'s scenario `planted`**, each a twin of the pack's manifest applied at install, as
   `crates/deep-show/src/familiar.rs` applies #2054's to every recipe with a step that makes a light:

| Value | The wrong program | Lives in | Criterion |
|---|---|---|---|
| `range_word_dropped` | Exists at the base: every light step writes no `range`, so the light takes our automatic range (35.68 m at 800 lm at EV100 5.76, 25.23 m one stop up) | `familiar.rs`, unchanged | AC1, AC2 |
| `attenuation_radius_copied_as_metres` | Centimetres copied as metres: each light step's `range` is its shipped expression times 100, so 600 cm gives 600 m and the omitted default 1000 m | `familiar.rs`, new | AC1, AC2 |
| `attenuation_radius_in_source_radius` | The distance put in the source radius: each light step's shipped `range` expression is written to `radius` instead, and the step writes no `range`, so 600 cm gives a 6 m emitting radius and the automatic range | `familiar.rs`, new | AC1, AC2 |

   In AC1 each twin must fail naming all four lights, and point_600 must read the twin's own value (no range; range
   600 m; radius 6 m and no range). In AC2 each must fail naming `point_600 at 6 m` and `spot_600 at 6 m`, at one of the
   two exposures or both.
   If the next version carries a `census.json`, the pack check runs `field.effect` at install, and a twin in which
   `AttenuationRadius` changes nothing (`range_word_dropped`) may be refused there. A twin's test accepts that as its
   failure when the `packs` row is `refused` with a `field.effect` issue whose `actual.field` is `AttenuationRadius`,
   and the shipped version then installs in the same test. An installed twin must fail the judge.
6. **AC2's drawing and reading.** `deep-show run` expands `point_600` and `spot_600` through the version under test;
   the test copies each light's `kind`, `params` and `at`, as expanded, into a `deep-gpu` view3d document (#1634's
   `sessionDoc`, work-product class, 320 × 180) holding: a `camera@1` at the light's position looking along its axis
   (the light's own −Z turned by its `at.rot`, R = Rz·Ry·Rx), fov 90°, near 0.05 m; #1634's black `sky@1` with zero
   ambient; a matte white `material@1` (base colour 1, roughness 1, specular level 0); and one `mark.box@1` receiver,
   1 × 1 × 0.02 m, turned by the light's `at.rot`, its face toward the light standing 3 m or 6 m along the axis. One
   document per light and distance, each drawn under #1634's `look('none', ev)` at EV100 5.7635 and 6.7635: eight
   frames, targets `linear` and `ids`. A reading is the mean of R, G and B in the linear target over the 3 × 3 pixels
   about the pixel where the axis meets the receiver, each of which `ids` must show as the receiver. Zero is at most
   1e-5; positive is above 1e-5. By the design's formulas (ρE ÷ π, the inverse square and the window at 6 m), the 3 m
   readings should be about 1.98 for the point and 0.99 for the spot; the tests don't hold those values.

## The twins against each criterion

- AC1: `range_word_dropped` leaves no `range` (automatic); `attenuation_radius_copied_as_metres` gives 600 m and
  1000 m; `attenuation_radius_in_source_radius` gives no range and a 6 m or 10 m emitting radius. Each fails on all
  four lights. The base fails because no folder newer than `lights_cm-1.0.0` exists.
- AC2: under each twin the receiver at 6 m is lit at both exposures (the automatic range or 600 m reaches past it).
  The documentation test has no planted twin in the Proof; the base and 1.0.0's recipes (no `AttenuationRadius`
  input, empty `about`) fail it.
- AC3: the Proof names no twin. A recipe that accepts a negative distance or draws `false` fails; so does a change to
  1.0.0 that gives its lights a range, or a store that resolves a 1.0.0 pin to the newest version.

## Readings where the issue leaves a choice

- **"Neither changes the emitting radius"**: the light's `params.radius`, read as the design's 0.05 m when absent, is
  0.05 m within 1e-6 whether `AttenuationRadius` is written or omitted. 1.0.0 writes none.
- **Power tolerance**: the issue gives none for lumens; 1e-9 relative, as #433's suite reads power.
- **"Two exposures one stop apart"**: EV100 5.7635, where an automatic range's cut is today's 0.05 lx, and 6.7635.
- **"Reaches zero at 6 m"**: on the light's axis at 6 m, where the window is 0. A spot's receiver is on its axis too,
  so the tests hold whatever cone conversion #5527 lands.
- **"A negative distance"**: −600 cm. A zero distance isn't in the criterion and isn't tested.
- **"A request to disable inverse-square falloff"**: `bUseInverseSquaredFalloff: false`, the reference's own word.
- **"Existing 1.0.0 pins retain automatic range"**: read beside the next version, both installed in one scenario.
- **BLOCKED**: the issue says missing light observations are BLOCKED; the draw fails `BLOCKED:` when a light can't be
  expanded, a frame lacks its targets, or the receiver isn't under the read pixels.

## How the suite itself was checked

`BASE-FAILURE.txt` holds the base run: all 10 tests fail because no version newer than 1.0.0 exists. At the same base,
the suite was also run against throwaway pack folders written into `packs/` and deleted afterwards (never committed).
Each was a copy of `lights_cm-1.0.0` with these changes:

- A conforming `lights_cm-1.9.0` (AttenuationRadius ÷ 100 onto `range`, `min: 0`, `bUseInverseSquaredFalloff` in the
  recipe's `refuses`, the documentation text the surface asks for). 6 of 10 pass. The 4 that fail are the two new
  twins' tests, which fail as `bad_input` because deep-show doesn't know those planted names yet. The readings were
  1.978 (point) and 0.989 (spot) at 3 m and 0 at 6 m at both exposures. Under `range_word_dropped` they were 0.56 and
  0.28 at 6 m.
- The same pack with centimetres copied as metres, and with the distance in `radius` and no `range`. Each fails AC1's
  first test naming all four lights, and AC2's first test naming both lights at 6 m at both exposures.

## Not covered

`bUseInverseSquaredFalloff: true` or omitted; an `AttenuationRadius` of 0; `SourceRadius` and other inputs the issue
leaves out; the falloff curve's shape between 0 and 6 m beyond the 3 m reading being positive.
