# Acceptance tests for #5991: a road builder with kerbs, pavements, crossings and junctions, and ground cut and filled to meet it

Written first, blind, from issue #5991 (its body: Scope, Fields, eight acceptance criteria and Proof), the design
sections it links and the base commit `708434bda8` (main), by a job that never saw an implementation; none was looked
for, and no other worktree, branch, pull request, session or plan was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per
criterion, its real program and its planted twin.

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
  "join": 0.5, "bank": "6 * clamp(…u…, 0, 1)", "kerb": {"height": 0.15, "width": 0.3} , "pavement": {"width": 2},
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
