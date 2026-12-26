# A fresh draft of #1371's AC6 test, under Dogfooding

This folder judges one criterion of issue #1371 ("Data rasters: … spike maps with a linear height key …"), AC6
`#1371.7912117a`:

> Heights of 100 and 1,000 people differ by exactly 10 × in world units within 1e-6; a log height scale is refused,
> naming the item; a clamp shows the clipped row count, bound, and a planted hidden clamp fails; box count equals valid
> rows

It is a fresh draft of AC6's test under Dogfooding (docs/technical-design.md; AGENTS.md, Proof): a job that saw only the
issue, the design it links, the base commit and the suite's shared harness wrote it, blind to any implementation and to
the first draft of AC6's test. The implementing agent doesn't edit it; a dispute goes to another blind redraft.

## What was read

- Issue #1371's body (`gh issue view 1371`), and its ID from `scripts/proof-change.mjs` (`criterionId`).
- The design: `node scripts/design-section.mjs --issue 1371` (Asset: tables; Scale and encode; Inset: projected; Honest
  numbers), and docs/technical-design.md's Dogfooding.
- From `tests/acceptance/1371/`, only `README.md` (its † surfaces) and `helpers.ts`, which this folder imports and
  doesn't edit.
- At base `9e5abaf5f3` (`a98f272d5d` plus that suite), to learn how a surface is driven: `crates/deep-show/src/verdict.rs`
  (the honest-numbers row and its `numbers`), `crates/deep-show/src/lengths.rs` (#1183's disclosure numbers, `item`,
  `text`, `source`), `crates/deep-show/src/geometry.rs` and `src/spatial/regions.rs` (the `geometry` call's rows for a
  mapped set in 3D), `crates/deep-canvas-geo/src/map.rs` (`placement`), `crates/deep-canvas-marks/src/data.rs` (a
  scale's `domain`, `range`, `nice`) and `src/data/geo.rs` (`in_space`), `crates/deep-canvas-scene3d/src/module.rs`
  (`lit`), `src/scene/texts.rs` (an overlay's `role` is a size role) and `crates/deep-canvas-marks/looks/clean.json`
  (the session look's roles); and the suites `tests/acceptance/2014/` (`deep-show run`, `deep_show`, `geometry`),
  `1183/` (claims, `verdict`, the honest-numbers row), `898/` (places on a 3D map and their `geometry` rows) and `506/`
  (a 3D document's camera, sky and sun).

## The surfaces used

Every one is a † surface of `tests/acceptance/1371/README.md`, section 4 (Spikes) and section 6 (the planted programs),
driven through `deep-show run` as its section 7 says for AC6.

- **The spike map**: a `marks@1` set `spikes` with `mark: 'box'`, one row a place (key `place`), `encode.x` and
  `encode.y` `{lon, lat, scale: 'geo'}`, `paint.fill.role: 'ink'` and `height: {column: 'people', scale:
  'people-height'}`, plus `clamp: {max: 800, disclose: 'clamp-note'}` in the clamped map. The height scale is the
  `scale@1` item `people-height`, `{type: 'linear', domain: [0, 1000], range: [0, 50], nice: false}` (linear from zero,
  1,000 people 50 m), and in the log map `{type: 'log', domain: [10, 1000], …}`.
- **The scene**: a `profile: 'scene'` document with a perspective `camera@1`, a `sky@1`, a `light.sun@1` and the
  `projection@1` item `map` (equirectangular at (0°, 0°), 1 u a km, `placement: 'plane'`), requiring scene3d, marks2d,
  effects and geo. Its one paint role is `ink`, which the session's clean look defines; the overlay's `role: 'caption'`
  is a text size, not a paint role.
- **The disclosure**: the `overlay.text@1` item `clamp-note`, `{anchor: 'corner', role: 'caption', template: 'Spikes
  clipped at {max} people: {clipped} places', show: true}`, whose slots read the clamp that names it.
- **Calls**: alpha's `deep_show` of a document (writer's form, no layers) with `include: ['issues']`; `geometry` on
  `spikes`, read as `items[id = spikes].rows: {<place>: {place, height}}`, `height` in world units; and `verdict` on a
  claim of alpha's whose one deliverable is the clamped map stored on the panel and whose one requirement is `{kind:
  'honest_numbers'}`.
- **The refusal**: an error issue of code `geo.height_scale` naming `spikes` in its `ids` or its `path`, on a show
  whose outcome is `refused`.
- **The planted twin**: `DEEP_1371_PLANT=hidden_clamp` in `deep-show`'s environment (`withPlant` from the suite's
  helpers): deep-show applies the clamp but hides its disclosure. Its failure names `the clamp on spikes`.

## Readings where the criterion leaves a choice

- "Exactly 10 × in world units within 1e-6": the `geometry` heights of `market` (1,000 people) and `harbor` (100
  people), whose ratio is 10 within 1e-6. No absolute height is read.
- "Box count equals valid rows": the rows `geometry` gives for `spikes` are exactly the five places with a count; `moor`,
  whose count is NaN, has none.
- "Refused, naming the item": the log map's show is refused with `geo.height_scale` naming the set (the suite README's
  choice).
- "A clamp shows the clipped row count, bound": with the clamp at 800 people, the boxes of `market` (1,000) and `ford`
  (900) stand at 8 × the height of `harbor` (100), the clamp's bound; the clamped map's honest-numbers row is PASS, and its
  `numbers` hold 2 and 800 shown by `clamp-note` (group marks allowed), each with a `source` string naming `spikes`
  (`spikes`, or a path under `items/spikes`).
- "A planted hidden clamp fails": the same judge, run with `hidden_clamp`, finds a failure naming `the clamp on spikes`.

## The fixture

`fixtures.ts`, made in code at run time: six places, `harbor` (−0.3°, 0.2°) 100 people, `market` (0.25°, 0.25°) 1,000,
`mill` (−0.1°, −0.2°) 450, `ford` (0.3°, −0.15°) 900, `moor` (0°, 0.05°) no count (NaN), `quay` (−0.25°, −0.3°) 250.
No title, name or description holds a digit, and the disclosure's words hold no number word.

## Run

```sh
CARGO_TARGET_DIR=/tmp/deep-1371-redraft-target node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1371-redraft-ac6b --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1371-redraft-ac6b/tsconfig.json
```

The test builds `deep-show` (`--no-default-features --features full`) under `scripts/lease` with the suite's
`binary`, so the folder runs alone (`lane.json`, `binary`). Nothing needs a GPU or a window.

## Criterion and tests

| Criterion | Test (`ac6-spikes.test.ts`) | What it checks |
| --- | --- | --- |
| AC6 `#1371.7912117a` | heights of 100 and 1,000 people differ by exactly 10× … | the linear map is presented; `market` ÷ `harbor` = 10 within 1e-6; boxes for exactly the five valid rows; the log map refused with `geo.height_scale` naming `spikes` |
| AC6 `#1371.7912117a` | a clamp at 800 people shows its clipped row count and bound … | the two clipped boxes at the bound; honest numbers PASS with 2 and 800 shown by `clamp-note`, traced to `spikes`; `hidden_clamp` fails naming `the clamp on spikes` |

## At the base

Run once at `9e5abaf5f3`: both tests fail because the base has no spike surface. It doesn't read `height.column`, so
the NaN in `people` is a value nothing encodes, out_of_range, and every spike map is refused; with the NaN replaced
(a probe), it refuses `mark: 'box'`. A probe shows the same scene with a plain point set in role `ink` and the
overlay is presented, so the fixture's roles hold under the session's clean look. `BASE-FAILURE.txt` holds the run's
output and the probe's answers.
