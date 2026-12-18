# Acceptance tests for #1369: map furniture that reads the view: a scale bar, ground bar, north arrow, graticule and locator computed from the projection and camera, refused where they would lie

Written first, blind, from issue #1369 (its Scope, its Fields, its eight acceptance criteria, its Proof line and its
Depends on), the design sections it links (Scale and encode, Honest numbers, The closed function list, Inset: projected),
Camera `camera@1`, `docs/adr/0105-maps-on-the-canvas.md`, and base commit `2f549b7ecb` (origin/main), by a job that
never saw an implementation, a branch or a pull request for it. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## The surface under test

No new binary and no new subcommand. The suite drives three that exist at the base, each extended only by the fields
below: `deep-canvas-render geometry` and `raster` (#373, #399, #898's projection answer), `deep-show run`'s `deep_show`
and `geometry` calls (#420, with #224's `t` and `play: {fps}`), and `deep-gpu run`'s `view3d` (#378, #506).

**Every name marked † is this job's choice**, the smallest the criteria need, because neither the issue nor the design
gives it. The implementer builds exactly these, or a dispute goes to a blind redraft.

Conventions. Times are whole flicks (705,600,000 a second). A 2D document is in u, y down, one u a px at zoom 1. A 3D
scene is metres, +Y up; #898's plane placement puts east on +x and north on −z at y = 0, `scale` world metres per km. A
frame px is counted from the frame's top left corner, x right, y down. A `camera@1` is the base's: `fov` spans the wider
side of the frame, and an orbit's eye sits at `target + distance · (cos el · sin az, sin el, cos el · cos az)`.

### 1. The five marks†

Each is a `marks@1` item of the `geo` module, as #898's `regions` set is: `params.mark` names it and its fields sit
beside it, with no `n`, `columns` or `encode`. It reads the document's one `projection@1` item and the camera at t.

```json
"bar":    {"kind": "marks@1", "params": {"mark": "scale_bar", "at": [200, 100], "max": 180, "unit": "km", "divisions": 4}}
"ground": {"kind": "marks@1", "params": {"mark": "ground_bar", "at": [0, 0], "km": 0.2, "bearing": 90}}
"arrow":  {"kind": "marks@1", "params": {"mark": "north", "at": [115, 36], "kind": "true"}}
"grat":   {"kind": "marks@1", "params": {"mark": "graticule", "every": 5, "labels": "edge", "paint": {"stroke": {"role": "muted", "width": 1}}}}
"loc":    {"kind": "marks@1", "parent": "overview", "params": {"mark": "locator", "main": "cam", "max_km": 10}}
```

- `scale_bar.at`† is a point of the frame: document u on a 2D page, frame px in a 3D scene. Its ends lie on the
  frame's horizontal line through `at`.
- `north.at`† is `[lon, lat]`, as `ground_bar.at` is; `kind` is `"true"` or `"grid"`.
- `locator.main` names the main view by its `camera@1` item's ID†. The locator sits on the overview inset by `parent`†:
  an `overlay.view@1` (#506's kind) that draws its own camera.

### 2. The fixtures

**2D map documents** (`profile: "figure"`, `requires.modules.geo: "^1"`, one writer layer, ids `doc-1369-…`), each with
#898's projection item `{"id": "map", "kind": "projection@1", "params": {…}, "at": {"pos": [x, y, 0]}}`:

| Fixture | Size (u) | Projection params | `at.pos` | Marks |
|---|---|---|---|---|
| `equator` | 400 × 200 | `mercator`, center `[0, 0]`, scale 1.5 | `[200, 100]` | `bar-equator`: scale_bar at `[200, 100]`, `max: 180` |
| `north60` | 400 × 200 | `mercator`, center `[0, 0]`, scale 1.5 | `[200, 100 + 1.5 · R · ln tan 75°]` = `[200, 12685.5255…]` | `bar-60n`: scale_bar at `[200, 100]`, `max: 360` |
| `albers-grid` | 1016 × 1372 | `albers`, center `[110, 30]`, parallels `[25, 47]`, scale 0.5 | `[508, 706]` | `grat`: graticule `every: 5`, `labels: "edge"` |
| `flat` (pictures only) | 1016 × 1372 | as `albers-grid` | `[508, 706]` | `grat`, a scale_bar at `[160, 1300]`, a true `north` at `[110, 30]` |

So the page of `north60` shows the ground around 60°N on the central meridian, the equator 12,585.5 u below it; each
Mercator page varies in ground per px by under 2%, below `vary`. The `albers-grid` page is cut so the meridians 100° to
120°E and the parallels 20° to 40°N cross it and 95°E, 125°E, 15°N and 45°N don't.

**3D scenes** (`profile: "scene"`, size 1920 × 1080, `camera: "cam"`, `requires.modules`: scene3d, marks2d, effects,
geo; #506's `doc3` envelope), each with a projection `{"kind": "equirectangular", "center": [0, 0], "scale": 1000,
"placement": "plane"}` at the origin, so one world metre is one metre of ground at the equator:

| Fixture | Camera `cam` | Marks |
|---|---|---|
| `nadir` | `{"projection": "perspective", "position": [0, 1000, 0], "target": [0, 0, 0], "fov": 91.4928445…}` (60° vertical) | `bar`: scale_bar at `[960, 540]`, `max: 300` |
| `tilted` | `{"projection": "perspective", "target": [0, 0, -1000], "orbit": {"azimuth": 0, "elevation": 45, "distance": 1414.2135…}, "fov": 91.4928445…}`: nadir at the origin, looking north (+y on the ground) | `bar` as `nadir`'s; `ground`: ground_bar at `[0, 0.0089932…]` (the frame's centre, 1,000 m north), `km: 0.2`, `bearing: 90`; `loc` on `overview` |
| `albers-north` | the `nadir` camera, over `albers`, center `[105, 36]`, parallels `[25, 47]`, scale 1 | `arrow-115`, `arrow-95`, `arrow-105`: true north at `[lon, 36]`; `grid-115`, `grid-95`, `grid-105`: grid north |
| `albers-north-30` | as `albers-north`, `target: [0.0005, 0, -0.000866…]`: a heading of 30° | the same six |
| `orbit` | `{"target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 88, "distance": 1000}, "fov": 91.49…}`, a channel on `items/cam/params/orbit/azimuth` from 0 at 0 s to 360 at 10 s, linear; `transport.span: "10s"` | `bar`, `ground` at `[0, 0]`, `arrow` true at `[0, 0]`, `loc` on `overview` |

The overview inset in `tilted` and `orbit`: `"overview": {"kind": "overlay.view@1", "params": {"camera": "overview-cam",
"include": ["ground"], "size": [0.3, 0.3], "border": "ink"}}`, `"overview-cam": {"kind": "camera@1", "params":
{"projection": "orthographic", "position": [0, 8000, 0], "target": [0, 0, 0], "view_width": 12000}}`, and
`collections: {"ground": {"members": ["grat", "loc"]}}` with a graticule `grat` (`every: "auto"`).

### 3. Calls and what the tests read

| Call | Sent | Read |
|---|---|---|
| `deep-canvas-render geometry` | `{doc, item, t: 0, look, view: {zoom: 1}}` on a mark of a 2D fixture | the answer's mark fields below, in document u |
| `deep-show run` `geometry` | `{doc, items: [ids], t}`: a seek; with `play: {fps: 30}`: played from 0 | `items: [{id, …the mark fields below}]`, in frame px and ground metres |
| `deep-canvas-render raster` | `{out, doc, look, t: 0, view: {zoom: 1}}` | the PNG (criterion 8) |
| `deep-gpu run` `view3d` | `{doc, look, size: [960, 540], frames, fps, capture, targets: ["final"]}` | finals by hash (criterion 8) |

The mark fields†, the same on both geometry calls:

- scale_bar: `bar: {km, px, ends: [[x, y], [x, y]]} | null` and `refused: {code: "geo.scale_varies", item, ratio} |
  null`, exactly one of them non-null. `km` the bar's ground length, `px` its drawn length, `ratio` the largest ground
  per px across the frame over the smallest, measured along the frame's x.
- ground_bar: `ends: [[x, y], [x, y]]`, where its two ends draw in the frame.
- north: `angle`, degrees clockwise from the frame's up to where the arrow points, and `at: [x, y]`, where it draws.
- graticule: `lines: [{kind: "meridian" | "parallel", deg, points: [[x, y], …]}]`, one entry per stroked polyline (a line
  cut at the antimeridian is two entries with one `deg`).
- locator: `footprint: [[x, y], …]`, the polygon in ground metres east and north of the projection's origin (world x,
  −z), and `clipped: bool`.

### 4. Planted programs†

| Name | Reached by | Criterion | The wrong program | The failure names |
|---|---|---|---|---|
| `bar_from_bounds` | `deep-canvas-render geometry`'s `planted` | 1 | a scale bar's ground per px read from the projection's bounds over the frame, the same wherever it sits | `bar-60n` |
| `north_typed_angle` | `deep-show run`'s scenario `planted` | 4 | a north arrow at a typed 0°, never projected | `arrow-115` |
| `straight_parallel` | `deep-canvas-render geometry`'s `planted` | 5 | each parallel drawn as one straight segment between its ends in the frame | `parallel 30` |
| `locator_axis_box` | `deep-show run`'s scenario `planted` | 6 | the footprint as the axis-aligned box around the frame rays' ground hits | `cam` |

Each changes nothing else.

## Criteria and tests

| Criterion | File | What fails a wrong program |
|---|---|---|
| 1 `#1369.81df166f` | `ac1-mercator-bar.test.ts` | both bars 100 km, the one at 60°N 2.000 × the one on the equator within 0.5%; `bar_from_bounds` |
| 2 `#1369.b036cdd3` | `ac2-nadir-bar.test.ts` | a 200 m bar at 187.06 px within 0.5 px |
| 3 `#1369.10a67c78` | `ac3-tilted.test.ts` | the refusal `geo.scale_varies` naming `bar` and 3.73; the ground bar 132.27 px across within 0.5 px |
| 4 `#1369.5ad72f3f` | `ac4-north.test.ts` | true arrows −5.770°, +5.770°, 0°; grid 0°; heading 30° shifts all six by 30°; `north_typed_angle` |
| 5 `#1369.82998afb` | `ac5-graticule.test.ts` | 5 meridians and 5 parallels, each parallel within 0.25 px of its arc; `straight_parallel` |
| 6 `#1369.9446b167` | `ac6-locator.test.ts` | the four corners within 0.5 m, every vertex on that quad; `locator_axis_box` |
| 7 `#1369.7230c965` | `ac7-seek-play.test.ts` | bar, arrow, ground bar and footprint equal on seek and on play at 20 times over the 10 s orbit |
| 8 `#1369.ce696299` | `ac8-taste.test.ts` | no recorded call on exactly this run's pictures and recording |

Every expected value is a closed form in `closed-forms.ts` or the issue's number, never the product's.
