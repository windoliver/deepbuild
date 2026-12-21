# A fresh draft of #1371's criterion 6, `#1371.7912117a`

> Heights of 100 and 1,000 people differ by exactly 10 × in world units within 1e-6; a log height scale is refused,
> naming the item; a clamp shows the clipped row count, bound, and a planted hidden clamp fails; box count equals valid
> rows

This folder is a fresh draft of AC6's test under Dogfooding (docs/technical-design.md) and AGENTS.md (Proof): a second,
independent test of the same criterion beside `tests/acceptance/1371/`. It was written blind at `9e5abaf5f3` (base
`a98f272d5d` on origin/main plus the first-draft suite, no implementation). The implementing agent doesn't edit these
files; a dispute goes to another blind redraft. Nothing outside this folder was edited.

## What was read

- Issue #1371's body (Scope, Fields, the nine criteria), and nothing else on GitHub.
- The design: `node scripts/design-section.mjs --issue 1371` (Asset: tables; Scale and encode, with the geo module's
  "Spike heights take only a linear scale from zero, a key draws reference spikes at true height on the same ground, a
  clamp names a count shown on screen, and a missing row draws no box"; Inset: projected; Honest numbers).
- From `tests/acceptance/1371/`, only `README.md` (its surfaces marked †, section 4 "Spikes", section 6's
  `hidden_clamp` and section 7's AC6 reading, and the spike-map fixture) and `helpers.ts`, which these tests import.
  No other file of that folder.
- At the base, for the harness and form: `tests/acceptance/2014/` (`deep-show run`, `deep_show`, `geometry`,
  presented and refused shows), `tests/acceptance/1183/` (claims, honest numbers through `verdict`, the row's
  `numbers`), `tests/acceptance/898/` (the projection item, lon/lat columns, a 3D mark set's geometry rows),
  `tests/acceptance/506/helpers.ts` (a 3D document's camera and sun); and in the code:
  `crates/deep-show/src/spatial/regions.rs` (`geometry` rows of a mapped set), `crates/deep-show/src/verdict.rs` and
  `lengths.rs` (the honest-numbers row and how an overlay's numbers are listed), `crates/deep-canvas-marks/src/data.rs`
  (the marks a set draws today, none of them a box), `crates/deep-canvas-scene3d/src/scene/mapped.rs`,
  `scene/texts.rs` (an overlay's `role` is a text size: `caption`), `module.rs` (`lit`), and
  `crates/deep-canvas-marks/looks/clean.json` (the session look's roles).

## The surface the tests use

All from the first draft's README, section 4 (†): nothing here is new.

- **The spike map** (`fixtures.ts`): a `scene` document, 640 × 480, an orthographic camera and a sun, the projection
  item `map` (`equirectangular` at (0°, 0°), 1 u a km, `placement: plane`), the height scale `spike_height` and the set
  `spikes`. Six places, keyed `place`: arden 100 people, brook 1,000, cliff 400, dale 900, elm 250, and fern with no
  count (NaN). The set is `marks@1` with `mark: 'box'`, `encode.x` and `encode.y` `{lon, lat, scale: 'geo'}`, `paint:
  {fill: {role: 'accent'}}`, and `height: {column: 'people', scale: 'spike_height'}` beside `encode` in its params
  (read as the README lists it, a field of the set like `mark` and `encode`). `spike_height` is `scale@1` `{type:
  linear, domain: [0, 1000], range: [0, 50], zero: true, nice: false}`: 1,000 people 50 m. The log twin is `{type: log,
  domain: [1, 1000], range: [0, 50]}`. The clamped map adds `clamp: {max: 800, disclose: 'clamp_note'}`, which clips
  brook and dale, and `clamp_note`, an `overlay.text@1` `{anchor: corner, role: caption, template: '{clipped} places
  clipped at {max} people', show: true}`. No title, name or description holds a digit or a number word.
- **Roles**: `accent` (the boxes' fill, a role of the shipped clean look `deep-show run` presents every document under)
  and `caption` (the overlay's text size). See "At the base" for the probe that shows a plain 3D map with them is
  presented.
- **Calls**, through `deep-show run` (the `deep-show` binary `helpers.ts` builds): alpha's `deep_show` of the agent's
  form (no layers) with `include: ['issues']`; `geometry {doc, items: ['spikes']}`, read as `items: [{id, rows:
  {<key>: {place, height}}}]`, `height` in world units, one row a box; and `verdict` on a claim of alpha's whose one
  deliverable is the clamped map stored on the panel (with a layer of yours) and whose one requirement is `{kind:
  honest_numbers}`.
- **The readings**: boxes are the geometry rows; heights of brook and arden must differ by exactly 10× (|h₁₀₀₀ − 10
  h₁₀₀| ≤ 1e-6 world units, h₁₀₀ above 0). The log map's show must be `refused` with an error of code
  `geo.height_scale` whose `ids` or `path` names `spikes`. The clamp shows on screen when the honest-numbers row is PASS
  and its `numbers` list 2 and 800 shown by `clamp_note` (an entry's `item`), traced to the set (a string in its
  `source` is `spikes`, `items/spikes` or a path under either). The clamped map's boxes must stand at their own heights
  with brook and dale at 800 people's, so the 2 shown is the count the drawing clips.
- **The planted twin**: `DEEP_1371_PLANT=hidden_clamp` in `deep-show`'s environment ("applies a clamp but hides its
  disclosure"). The clamp test runs the same scenario with it, and its failures must name `the clamp on spikes`.

## Criteria and tests

| Criterion | Test (`ac6-spikes.test.ts`) | What it checks |
| --- | --- | --- |
| AC6 `#1371.7912117a` | `spikes of 100 and 1,000 people stand exactly 10× apart in world units, the place with no count draws no box, and a log height scale is refused naming the set` | the linear map is presented; its boxes are exactly the five valid rows (fern draws none); brook's height is 10 × arden's within 1e-6; the log map is refused with `geo.height_scale` naming `spikes` |
| AC6 `#1371.7912117a` | `a clamp at 800 people shows on screen the 2 rows it clips and its bound, and the planted hidden_clamp fails naming the clamp on spikes` | the clamped map is presented with five boxes, brook and dale at 800 people's height; honest numbers PASSes and lists 2 and 800 shown by `clamp_note`, traced to `spikes`; with `hidden_clamp` the same check fails naming `the clamp on spikes` |

## Run

```sh
CARGO_TARGET_DIR=<a target folder no other tree uses> node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1371-redraft-ac6a --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1371-redraft-ac6a/tsconfig.json
```

The file builds `deep-show` (`--no-default-features --features full`) under `scripts/lease` with `CARGO_INCREMENTAL=0`
through `../1371/helpers.ts`, so the folder runs alone (`lane.json`). Nothing needs a GPU or a window.

## At the base

Run once at `9e5abaf5f3` under a test grant; both tests fail for the missing surface. The spike map is refused at
`items/spikes/params/columns/people/data`: the base reads no `height.column`, and a NaN is missing only in a column the
set encodes. With fern counted, a probe shows the refusal at `items/spikes/params/mark`: there is no box mark. So
`geometry` answers no rows, the log map raises no `geo.height_scale`, and honest numbers on the clamped map PASSes with
no numbers listed, so 2 and 800 aren't shown. The planted run isn't reached. The same probe shows a plain 3D map with
the set as `mark: point` (fill role `accent`, overlay role `caption`) presented with no issue under the session's
clean look. `BASE-FAILURE.txt` holds the run and the probe.
