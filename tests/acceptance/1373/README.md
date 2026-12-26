# Acceptance tests for #1373: measure on a map, real kilometres, real rise, slope and aspect at a point on a geo placement, with exaggeration undone

Written first, blind, from issue #1373 (its Scope, its Fields, its six acceptance criteria, its Proof line), the design
sections it links (`node scripts/design-section.mjs --issue 1373`: Selection (session state), Units and axes, Builder
plate: terrain), AGENTS.md, CONTRIBUTING.md and the base commit `658b8cd641` (origin/main), by a job that never saw an
implementation; none existed, and no other worktree, branch, pull request or stash was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## The surface under test

**One binary, no new call.** Everything runs through `deep-show` (`cargo build --locked --bin deep-show
--no-default-features --features full`, as #1217's suite builds it): `deep-show run` (#393's scenario, one JSON line in,
one answer out) on #383's virtual clock, and `deep-show screen` (#1162's window) for the two pictures. The measure tool
is #1217's, as the base has it: the document's `viewer_tools: {measure: true}`, the viewer's setting
`{type: "control", control: "measure", value: true}`, clicks (`down` then `up` at one `pos`) placing A then B, and every
`input` reply's `state.measure` with `on`, `a: {item, point}`, `b`. The map is #898's, as the base has it: a
`projection@1` item with `placement: {plate: {plate, scale (m per km), exaggerate}}` onto a `plate@1` terrain plate,
`exaggerate` in #1183's disclosed form `{factor, disclose}` with an `overlay.text@1` saying so.

**Every name marked *(chosen)* is this job's**, the least the criteria need; the rest are the issue's or the design's.

| Surface | What the tests send or read | Whose word |
|---|---|---|
| `state.measure.reading` | *(chosen: the key and where it is read)* an object in every `input` reply's `state.measure` while the tool is on in a document whose part sits on a geo placement | the fields are the issue's (Fields: Reading) |
| `reading.km` | a number: the great-circle distance between A and B through the projection's inverse (`geo_km`), in km; `null` with fewer than two points or when either lies off the plate | the issue's |
| `reading.rise_m` | a number: the rise between A and B in source metres, the plate's heights with `exaggerate` undone; `null` as `km` is. The tests compare its magnitude | the issue's |
| `reading.geo` | `{lon, lat, elevation_m, slope_deg, aspect_deg}`, numbers, at the hover; aspect 0 north, 90 east; none of the five a number when the hover is off the plate | the issue's; *(chosen: that `geo` is the hover's)* |
| a hover | `{type: "move", pos}` with no button down, the tool on (the base's event) | the issue's "a hover"; *(chosen: the event)* |
| `reading.why` | *(chosen)* a non-empty sentence whenever a point the hover or the measure asks about lies off the plate, so it reads no number | the issue's "says why" |

The earth model's label on the distance is in the issue's Scope, but no criterion holds it, so no test reads it.

### Planted programs *(names chosen)*, reachable only by the scenario's `planted`

| Name | The wrong program | Criterion | The test fails |
|---|---|---|---|
| `measure_document_units` | `km` is the drawn distance between A and B in document units (m on the plate ÷ 1000), never through the projection's inverse | 1 | its reading lies more than 0.1 km from 368.7 (it reads about 3.6 km) |
| `rise_keeps_exaggeration` | `rise_m` is read without dividing by `exaggerate` | 2 | it reads 900 m, not 300 m within 1 m |
| `slope_keeps_exaggeration` | `slope_deg` is read without undoing `exaggerate` | 3 | it reads 60.0°, not 30.0° within 0.1° |

Each planted test asserts the named wrong value too (the issue's "a planted reader gives 900 m", "gives 60.0°", "reads
differently"). `twins.json` maps each criterion to its planted program. Criteria 4 and 5 name none.

## Criteria to tests

IDs are `#1373.` and the first 8 hex digits of the SHA-256 of each criterion's text, white space collapsed.

| AC | ID | File (tests) | What it asserts |
|---|---|---|---|
| 1 | `#1373.747dacae` | `ac1-distance.test.ts` (3) | On a flat plate at 10 m per km, clicks where the map puts 34°N 108°E and 34°N 112°E place A and B on the plate within one pixel of those places; `reading.km` is 368.7 within 0.1 on `albers` and on `mercator`; `measure_document_units` reads more than 0.1 km away |
| 2 | `#1373.3f22fac1` | `ac2-rise.test.ts` (2) | Clicks on two flat terraces whose source heights differ by 300 m, on a plate drawn at `exaggerate: 3`: `|rise_m|` is 300 within 1; `rise_keeps_exaggeration` reads 900 within 1 |
| 3 | `#1373.cf0d7894` | `ac3-slope.test.ts` (2) | Hovers on the north, east, south, west, northeast and southwest flanks of a cone of real slope 30° drawn at `exaggerate: 3`: each `slope_deg` is 30.0 within 0.1; `slope_keeps_exaggeration` reads 60.0 within 0.1 on the east flank |
| 4 | `#1373.cc8f0c2a` | `ac4-aspect.test.ts` (1) | Hovers on the cone's east and north flanks: `aspect_deg` 90 and 0 within 1° (compared round the circle) |
| 5 | `#1373.d13a1faf` | `ac5-off-plate.test.ts` (2) | A hover on the plate reads all five numbers, then a hover on a block beside the plate reads none of them and `why`; a measure across the plate reads `km` and `rise_m`, then one from the plate to the block reads neither and `why` |
| 6 | `#1373.fccf350b` | `ac6-taste.test.ts` (1) | The check run makes the measure of criterion 1 on the `albers` plate and a hover on the cone's east flank at the reference window, checks each by its reply, takes both with `deep-show screen` (1512 × 982 points at 2×), writes `docs/evidence/1373/measure-plate.png` and `hover-cone.png`, prints their SHA-256s and reads `TASTE.json` (The taste call). Never passes on its own |

## Fixtures

Made at test time in `helpers.ts`, truth by construction; no file on disk, no personal data. Every document is a 3D
`scene` offering the measure tool, seen by an orthographic camera from 9,000 m up looking at the origin, tilted 1e-3
rad off the vertical so its basis has one reading (camera@1's pinhole basis, +Y up; a frame point's x is
`w/2 + (d·right)·w/view_width`, y likewise down), so a click's place on the plate is its plan position whatever height
the plate is drawn at. The map's center is (110°E, 35.25°N), `albers` on parallels 25° and 47°, placed by the base's
#898 closed forms (registry: Mercator scaled by cos of the center's latitude, Albers' two-parallel cone); east is +x,
north is −z, at `scale` m per km from the plate's origin. Every plate is drawn at `exaggerate: {factor: 3, disclose:
"relief_note"}`.

- **The flat plate** (criteria 1 and 6): `plate@1` of height `0`, 6,400 × 4,800 m, spacing 800, tile 1,600, one level;
  10 m per km. View 7,200 m across 1,200 × 900 px (6 m a px; 1512 × 982 for criterion 6). The picks fall at
  (±1,811.8, 1,396.7) m on `albers` and (±1,816.1, 1,379.4) m on `mercator`, each at least 42 px from every sample,
  edge midpoint and cell centre of the sample grid (the test checks 16 px, twice `snap`), so no snap moves them; the
  plate's drawn distance between them is about 3,624 m, 3.6 km in document units.
- **The terraces** (criterion 2): the same plate and view on `albers`, height `300 * min(1, max(0, (position.x + 800) /
  1600))`: 0 m west of x = −800, 300 m east of x = 800. A at (−2,000, 600), B at (2,000, −600).
- **The cone** (criteria 3 to 6): `plate@1` 2,000 m square, spacing 5, tile 500, one level, height
  `tan 30° · max(0, 800 − |position|)`, at 1,000 m per km so plan metres are real metres; its real slope is 30° on every
  flank, and drawn three times taller it would read atan(3 tan 30°) = 60.0°. View 3,600 m across 900 × 900 px. Hovers
  at 400 m from the apex on each named flank (north is −z), where a sample cell is 1/80 of the radius. A `slab@1` block,
  300 × 100 × 300 m at (1,300, 0, 0), stands off the plate's east edge.

## Readings where the issue and design leave a choice

- **"Two picks … read 368.7 km"**: clicks with the tool on; `reading.km` after the second. 368.716 km is the closed form
  of `geo_km` on the sphere of 6,371.0088 km; the test holds the issue's 368.7 within its 0.1 km.
- **"A 300 m real rise reads 300 m"**: the magnitude of `rise_m` between two clicks on flat ground 300 source metres
  apart in height; flat, so a snap within the terrace changes nothing.
- **"Slope reads 30.0° on any flank"**: six flanks by hover. **"East flank aspect 90°, north 0°"**: by hover, compared
  round the circle.
- **"A point off the plate"**: a point on a part that sits on no geo placement, beside the plate, both as a hover and
  as B of a measure whose A is on the plate. "Says why" is a non-empty `why`; its words aren't held.
- **The taste call's pictures** are of the app (`deep-show screen`); the issue names no web player.

## Not asserted, because no criterion says so

The earth model's label; longitude, latitude and elevation values; the readout's text; the overlay as drawn (criterion
6 shows it); the web player; snapping of a hover; a point outside the projection's domain; `lambert_conic`,
`orthographic` and `equirectangular`; that nothing enters a document, the record or the input track (#1217's suite holds
that for the tool).

## The taste call *(names chosen)*

`ac6-taste.test.ts` writes the two pictures and reads `tests/acceptance/1373/TASTE.json`, which only a person's
recorded answer adds:

```json
{"issue": 1373, "criterion": "#1373.fccf350b", "verdict": "looks_right" | "looks_wrong", "when": "ISO 8601 time",
 "screenshots": {"measure-plate.png": sha256, "hover-cone.png": sha256}, "maker": {...}, "note"?: string}
```

No file, or a call on other SHA-256s, fails `INCONCLUSIVE:`; `looks_wrong` fails; `looks_right` on exactly this run's
two pictures passes. No other test reads a picture.

## Run them

```sh
for f in ac1-distance ac2-rise ac3-slope ac4-aspect ac5-off-plate ac6-taste; do
  NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
    node node_modules/vitest/vitest.mjs run --root tests/acceptance/1373 --no-file-parallelism $f.test.ts
done
node node_modules/typescript/bin/tsc -p tests/acceptance/1373/tsconfig.json
rm -rf tests/acceptance/1373/node_modules
```

Each file builds `deep-show` once in `beforeAll` and copies it out of `target/` (honouring `CARGO_TARGET_DIR`). Every
test and hook passes its own timeout, under the lane's 20 minutes a file; none reads a timing. Temporary folders are
removed after each test. `lane.json` runs the folder alone. The readings need no macOS gate: the issue runs them on any
machine, so a machine whose `deep-show` places no point fails them, never passes them. Criterion 6 is `INCONCLUSIVE:`
off macOS and until `TASTE.json` records the call.

## What the implementer adds outside this folder

`state.measure.reading` in `deep-show` (and the overlay for a hover in its window), the three planted names in the
scenario's `planted` list, and `docs/evidence/1373/` from a check run.

## Files

`helpers.ts` (build, scenario, calls, fixtures, references), the six test files, `twins.json`, `lane.json`,
`tsconfig.json`, `BASE-FAILURE.txt`.
