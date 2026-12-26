# Acceptance tests for #5991: a road builder with kerbs, pavements, crossings and junctions, and ground cut and filled to meet it

Written first, blind, from issue #5991 (its body: Scope, Fields, eight acceptance criteria and Proof), the design
sections it links and the base commit `708434bda8` (main), by a job that never saw an implementation; none was looked
for, and no other worktree, branch, pull request, session or plan was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per
criterion, its real program and its planted twin.

## What was read

- The issue's body, live, and `node scripts/design-section.mjs --issue 5991 --all`: Builder `extrude`: sweep along a
  curve; Builder plate: terrain; Curve `curve@1`; Shape; Asset job: navigate; Check input `nav.reach`; Honest numbers;
  Geometry audit. AGENTS.md, GLOSSARY.md.
- At the base, for call shapes only: the suites `441`, `2014`, `927`, `2009`, `271`, `3263-redraft-ac4`, `1636`, `1216`,
  `923`, `5979`, `1269`, `524`, `556`, `251`; `crates/deep-show/src/{geometry.rs, terrain.rs, geometry_audit.rs,
  verdict/certainty.rs}`, `crates/deep-canvas-scene3d/src/{geom.rs, terrain.rs}`,
  `crates/deep-physics-rapier/src/{runner.rs, runner/nav.rs, source.rs}`, `crates/deep-canvas/src/expr.rs`,
  `crates/deep-replica/src/drive/play.rs`.

## Run it

```sh
scripts/lease npm ci                                                   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- \
  npx vitest run --root tests/acceptance/5991 --testTimeout=600000 --no-file-parallelism [ac4-junctions]
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5991/tsconfig.json
```

The files build what they drive through the helpers they import: `deep-show` with every feature (#2014's: ac1 to ac7),
`deep-physics` (#2009's: ac5), `deep-logic` (#190's), a `deep-drive` replica (#184's and #556's) and `deep-gpu` (#524's),
all three for ac8. `lane.json` sets the folder alone. No hub, no runner job, no model is started or called.

## The surface

The issue fixes the builder's fields and defaults, the parts' names (`carriageway`, `kerb`, `pavement`, `crossing`,
`junction`), the walk graph's tags (`pavement`, `crossing`), a plate's `meets` and what each planted program does wrong.
**Every name below marked *mine* is this job's invention**, the least the criteria need; the implementer builds exactly
these, or a dispute goes to a blind redraft. What isn't marked stays as its own suite defines it: `deep-show run` and its
`deep_show` and `verdict` (#393, #403), `geometry` (#420), `terrain_rays` (#2014), `geometry.audit` (#405, a part as
`<item>#<part>` as #1636's), the honest-numbers row's `certainty` list (#1216), `deep-physics`'s `reach` (#3263) and a
mesh shape `from: {item}` (#927).

### The road item

```json
{"kind": "road@1", "params": {
  "lines": [{"curve": "street_a", "width": 7, "lanes": 2, "lane": 3.5, "kind": "street"}],
  "join": 0.5, "bank": "6 * smoothstep(0.2, 0.3, u)", "kerb": {"height": 0.15, "width": 0.3}, "pavement": {"width": 2},
  "corner": 4, "crossings": [{"line": 0, "at": 0.5, "width": 4}], "segment": 2000}}
```

- `kerb` and `pavement` take the string `"none"`, as a plate's `tracks` does. *Mine*: a crossing's `line` is the line's
  index in `lines`, from 0; its `at` is a fraction of that line's arc length.
- The curves are `curve@1` items of the same document. No fixture gives the road an `at`: its space is the world's.
- The line's height is the carriageway's top on the centre line. `bank`'s sign is yours: the tests take either side up.

### The plate that meets it

`{"kind": "plate@1", "params": {"terrain": {…}, "meets": {"roads": ["roads"], "skin": 0.05, "slope": 33}}, "at": {"pos":
[x, 0, z]}}`. *Mine*: `meets` stands in `params` beside `terrain`.

### `geometry` (`deep-show run`)

- *Mine*, a call field: **`"only": [field, …]`**. Each row then holds `id`, `kind` and those of its fields alone. Without
  it the reply is the base's.
- The road's row is every built item's: `positions`, `indices`, and `parts: {<part> → [triangle, …]}`, a triangle's number
  counting `indices` in threes. Each triangle is in one part. *Mine*, the part names:
  - `line.<l>.seg.<s>.<name>` for `carriageway`, `kerb`, `pavement` and `crossing`: `<l>` the line's index in `lines` from
    0, `<s>` its segment along that line **from 1**;
  - `node.<n>.<name>` for `junction`, and for the `kerb` and `pavement` that turn a node's corners; `<n>` from 0.
- *Mine*, on the road's row, **`road`**:

```json
{"segments": [{"line": 0, "segment": 1, "from": 0, "to": 1990.4, "key": "<hex>"}],
 "nodes": [{"node": 0, "at": [x, y, z]}],
 "walk": {"sha256": "<hex>", "bytes": "<base64>"}}
```

  `segments` lists every segment of every line, in order: `from` and `to` in metres of arc length along the line, `key` the
  content key it is built and kept under. `nodes` is where lines meet, `at` in world metres. `walk` is the walk graph: the
  bytes of a `nav.graph@2` in mesh form, as `reach` takes them, and their SHA-256. Its tags are `pavement` and `crossing`;
  each node's `tags` holds one of the two bits.
- *Mine*, on a plate's row, **`meets: {"key": "<hex>"}`**: the content key its cut and filled samples are kept under.
- The plate's row's `positions` are its samples in its own space, as #2014 has them.

### `terrain_rays` (`deep-show run`)

*Mine*: `item` may name a `road@1`. Its `shape` is then `{"kind": "mesh"}`, and for each ray, in world metres:
`drawn` meets the road's drawn triangles; `physics` is the nearest hit of the physics backend's ray query on the
document's static collision, the road's mesh shape and the height fields of the plates that name it in `meets`; `pick` is
a pick's point on them.

### `verdict` (`deep-show run`)

- `geometry.audit`: a road enters it as one solid a part, `<item>#<part>` *(mine: the part names above)*, so an overlap
  at a junction names an ID that starts with `roads#node.<n>.`.
- `honest_numbers`: in a document that `depicts: real`, the row's `certainty` list holds an entry for each of a road's
  parts, `{"item": "roads#line.3.seg.1.kerb", "kind": "documented" | "inferred"}` *(mine: the part in `item`)*. A road
  item carries no `certainty` of its own, and isn't refused for it.

### `deep-physics` and `deep-logic`

No new name: a static body's shape `{"kind": "mesh", "from": {"item": "roads"}}` builds from a `road@1` as from any drawn
item, in `deep-physics` with `scene` and `world`, in a play's replica and in `deep-gpu`'s `view3d`.

### Planted programs (*mine*: the names, each a `planted` of a `deep-show run` scenario)

| Name | Criterion | The wrong program |
|---|---|---|
| `road_banks_about_inner_edge` | 1 | the cross-section turns by `bank` about the bend's inner carriageway edge |
| `plate_ignores_meets` | 2 | the plate keeps every sample, whatever `meets` names |
| `road_collides_on_plate` | 3 | the road has no static shape; only the plates that meet it collide |
| `road_runs_to_line_end` | 4 | each road runs to its line's end, uncut, through the node's area |
| `road_walk_links_mid_block` | 5 | the walk graph also links the pavements on both sides of a street, away from any crossing |
| `road_marks_all_documented` | 6 | every part is marked `documented`, whatever the line's tags |
| `road_one_key` | 7 | every segment has the whole road's content key |

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s rule over each criterion's text. Each of files 1 to 7 holds two tests: the real
program, and the planted one failing the same judge.

| # | ID | File | What it holds |
|---|---|---|---|
| 1 | `#5991.b638e3a7` | `ac1-sections` | at 50 sections the carriageway over the line at the line's height, ± 3.5 × tan 6° either side in the bend and level on the straight, each kerb top 0.15 m over the edge, all within 1 mm; `road_banks_about_inner_edge` is 0.368 m up over the line at every section in the bend, each named |
| 2 | `#5991.e2272a80` | `ac2-cut-and-fill` | each of 1,002,001 samples: under the road 0.05 m under it; beside it, the side slope's rule; else the plate's without `meets`, bit for bit; `plate_ignores_meets` stands over the road, the first sample named with how far |
| 3 | `#5991.75ef9e4b` | `ac3-rays` | 80 points on carriageways, 60 on kerbs, 60 on the junction: the physics hit within 1 mm of the drawn top; `road_collides_on_plate` is 0.05 m under at every point on open carriageway, each named |
| 4 | `#5991.f2edfbfa` | `ac4-junctions` | a four-way and a T: no open edge with paving on both its sides, no hole, the audit PASS at 0.1 mm, the kerb's face within 1 cm of the 4 m arc at 23 angles a corner; `road_runs_to_line_end` fails the audit, an overlap naming `roads#node.<n>.` |
| 5 | `#5991.e12714a7` | `ac5-walk` | 24 pavements by 24 joined with six crossings; every pavement polygon off the carriageways, every crossing polygon on a crossing, every link over a shared edge; without crossings every pair in two blocks fails and is named, every pair in one block is joined; `road_walk_links_mid_block` has its link named |
| 6 | `#5991.31fec365` | `ac6-marks` | three roads' parts `inferred`, nine `documented`, the honest-numbers row PASS; `road_marks_all_documented` has the three roads named |
| 7 | `#5991.5a3ed526` | `ac7-segments` | 12 segments, 12 keys, none over 2,000 m, seams with no open edge at 0.1 mm; one moved point changes keys 4 to 6 and those of the plates they cross; `road_one_key` changes 12, and the count is named |
| 8 | `#5991.a2dcf189` | `ac8-taste` | the stills and the drive, INCONCLUSIVE without the recorded call |

`twins.json` lists the planted programs by criterion.

## Readings where the issue leaves a choice

- **Criterion 1.** "A 40 m bend" has a radius of 40 m; it turns 90° between two straights of 60 m. `bank` eases from 0 to 6°
  over the 20 m from 25 m to 5 m before the bend, and back after it; no section is sampled where it eases. The line's
  points and directions are `curve@1`'s own, from `geometry`'s `at`. "Either side" is measured in plan, square to the
  line. A height is read on the named part's nearest triangle, up to 2 cm across, so an edge drawn in chords is still read.
- **Criterion 2.** "The fixture road" is criterion 1's, on `20 * noise(…)`. The road's surface is the top of its drawn mesh;
  the footprint's edge is that mesh's outline in plan, and h the height at the outline's nearest point (any within 1 mm of
  the nearest). A sample within 5 mm of a kerb's face or of the outline may take either side's height. The 1 mm the
  criterion gives samples under the road is given to the side slope's bounds too.
- **Criterion 3** uses the four-way junction on a flat plate that meets it. The planted road's hits are judged where the
  plate's own cell lies wholly under open carriageway.
- **Criterion 4.** The roads are flat, 40 m from the node. The arc of radius `corner` is the kerb's face, where the
  carriageway ends, so its centre lies 7.5 m from both centre lines.
- **Criterion 5.** The nine nodes stand 60 m apart, joined by 12 streets, so the outer nodes are corners and Ts, and the
  pavements make five blocks: four inside and one round the outside. A crossing's polygon runs from pavement to pavement,
  over the dropped kerbs; it may be in several pieces.
- **Criterion 6.** The nine tagged lines carry `width`. No line carries `lanes` alone.
- **Criterion 7.** The line is 23.9 km, so that 12 segments of at most 2,000 m hold it before and after the edit, however a
  builder places its cuts. Point 18 of 49 moves 5 m across, which lengthens the road by some 5 cm: a builder whose later
  segments are cut, or keyed, by metres from the start rebuilds them all and fails. The plates crossed are read from the
  rebuilt segments' own `from` and `to`.

## The taste call (criterion 8)

`ac8-taste` writes four files to `docs/evidence/5991/` (ignored by git; `scripts/evidence-media.mjs` pushes them):
`junction.png`, a four-way junction with four crossings; `cut.png` and `fill.png`, one road through a hillside and over
its hollow; and `lap.apng`, #923's driver at `grip_use` 0.8 lapping its oval on a `road@1` along the driver's own line,
the car's wheels on the road's mesh shape. The lap's inputs come from one playtest run's `tracks`. The call is
`TASTE.json` in this folder:

```json
{"issue": 5991, "criterion": "#5991.a2dcf189", "verdict": "looks_right" | "looks_wrong", "who": "…", "when": "…",
 "files": {"junction.png": "<sha256>", "cut.png": "<sha256>", "fill.png": "<sha256>", "lap.apng": "<sha256>"}, "note": "…"}
```

Without it, or on other files than the run's, the test is INCONCLUSIVE, never a pass. No other test reads a picture.

## Not covered, because no criterion reaches it

`join` between ends that don't touch, `kerb` and `pavement` as `"none"`, a path's default width, `bank` as a number, a
crossing on a bend or a grade, and the refusals of the builder's fields.

## At the base

`BASE-FAILURE.txt` says what ran and what didn't. The judges of criteria 1 to 7 were tried outside the suite on hand-made
stand-ins of each fixture, right and wrong. The right stand-in for criteria 1 and 2 failed at first, by up to 1.6 mm. It
was then drawn finer, and the fixture's `bank`, which had eased in straight ramps, was given `smoothstep`. After that each
right one passed and each planted one failed as its test asks. No judge's tolerance was changed.
