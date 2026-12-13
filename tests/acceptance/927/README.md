# Acceptance tests for #927: static shapes built from drawn and imported meshes, and physics.agree

Written first, blind, from issue #927, the design sections it links and the base commit 5e6b5d89b8, by a job that never
saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #927: Scope, the 7 criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof, Oracle.
- `node scripts/design-section.mjs --issue 927`: The physics module; Shape; Builder `extrude`: sweep along a curve;
  Asset: meshes; Asset job: navigate; Check input `physics.query`; Check input `nav.reach`.
- The oracle page the issue links: no upstream test checks any of the 7 criteria.
- At the base, for names, shapes and helpers only: the suites `272`, `183`, `271`, `2009`, `251`, `415`, `2012`, `441`,
  `524`, `2457`, `453` (its glTF writer) and `532` (its headless Chrome page); `crates/deep-physics-rapier/src/{main.rs,
  runner.rs, runner/nav.rs, source.rs}` and `runner/timeline.rs`'s `determinism`; `packages/jobs/asset-tools/nav/*.mjs`;
  `crates/deep-canvas-sandbox/src/layouts.rs`'s static.shapes@1 entry; `scripts/physics-wasm32.mjs`.

## Run it

```sh
npm ci
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/927 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/927/tsconfig.json
```

Each file builds `deep-physics` through #2009's helper. `ac01-road.test.ts` builds `deep-show --features full` through
#441's helper and `ac05-sources.test.ts` through #415's. `ac04-decompose.test.ts` builds the wasm32 physics module with
`scripts/physics-wasm32.mjs` and runs it in headless Chrome through #532's `inChrome` (a page on 127.0.0.1, Chrome
stopped by its own PID). `ac05-sources.test.ts` runs the merge base's navigate tool from `git archive 5e6b5d89b8
packages/jobs/asset-tools/nav`, unpacked under `$TMPDIR/deep-927-base-5e6b5d89b844/`. The folder runs alone
(`lane.json`); nothing is timed. No model is called and nothing leaves 127.0.0.1.

**Linux x86_64** (criterion 4) is read from #520's cross-machine golden run on #1090, a folder named by
`DEEP_927_X64_LINUX_EXPORT` that holds `l-block.json` (that machine's `built_shapes` reply for the L-block scene) and
`l-block-planted.determinism.json` (its `physics.determinism` reply, `compare: "cross_machine"`, with
`DEEP_927_PLANT=decompose_thread_order`). Each run writes those two calls to `$TMPDIR/deep-927-proof/`
(`l-block.call.json`, `l-block-planted.determinism.call.json`). Without the folder that test throws `INCONCLUSIVE
(cross-machine)`, never PASS, and it doesn't hold the PR open.

## The surface under test

The issue and design name the shape fields (`from: {item | asset, part}`, `mesh`, `convex`, `decompose {max_hulls}`,
`box`, `inset`), `static.shapes@2`'s contents and `physics.agree`'s rays and failure. **Where they leave a name or a
shape open, this job chose the one below; the implementer builds to it**, or a dispute goes to a blind redraft.

1. **Where a world meets its sources.** Every call names a world of a scene, `{"scene": S, "world": "<ID>"}` (#1918's
   form). An item source is an item of `S`. An asset source is named by its glTF's sha256 (`from: {"asset": "<sha>",
   "part": "<glTF node name>"}`), and its bytes are in the scene under `physics.assets` (`{sha: base64}`), the key the
   base's `source.rs` already keeps mesh assets under, so the wasm32 build reads it with no files. A part is the glTF
   node of that name; `part: ["seat", "leg_1", …]` builds one shape per part as a compound.
2. **The world document's shapes**: `{"kind": "mesh", "from": {"item": "road"}}`, `{"kind": "convex", "from": …}`,
   `{"kind": "decompose", "from": …, "max_hulls": 4}`, `{"kind": "box", "from": …, "inset": 0.01}`, and on any built
   shape an optional `"source": "<sha256>"`: the source's content hash it was built from, refused at check when it
   isn't the source's hash now.
3. **`deep-physics` call `built_shapes`** `{"call": "built_shapes", "scene", "world", "threads": n (optional, the
   decomposer's worker threads)}` answers `{"ok": true, "world": <the world document with each built shape written
   inline, the document the navigate job takes as its input from>, "shapes": {<shape ID>: Built}}`, where Built is,
   each with `"source"`, the source's content hash (64 hex):
   - `mesh`: `{"kind": "mesh", "source", "vertices": [[x, y, z]], "triangles": [[a, b, c]]}`, in world metres; for
     an item, its evaluated vertices in order placed by its world transform and its triangles in order;
   - `convex`: `{"kind": "convex", "source", "points": [[x, y, z]], "distance": m}` (the hull's stated distance);
   - `decompose`: `{"kind": "compound", "source", "children": [{"kind": "convex", "points"}]}`;
   - `box`: `{"kind": "box", "source", "half": [x, y, z], "pose": {"pos", "rot"}}` (the shrunk half extents with
     `inset`); over a list of parts, `{"kind": "compound", "source", "children": [{"kind": "box", "half", "pose"}]}`.
   The decomposition's bytes compared are each hull's point count as u32 and its points as f32, little-endian.
4. **Refusals** are `check`'s error issues (`{"ok": true, "issues": [...]}`, `severity: "error"`): a moving source's
   issue names the item's ID; a stale one names the item's ID, the hash the world names and the hash now.
5. **`deep-physics` call `agree`** (`physics.agree`) `{"call": "agree", "scene", "world", "shapes": [<shape ID>],
   "grid": 64}`, `tolerance` 1 mm by default, answers `{"ok": true, "kind": "physics.agree", "verdict": "PASS" |
   "FAIL", "failures": [{"shape": "<ID>", "ray": <non-null: the grid and the ray's index, origin and direction>,
   "gap": m}], "result": {"rays": n}}`. A 64 grid casts 5 × 64 × 64 = 20,480 rays a shape: one grid down and four
   slanted. A failing fit may name only its shape.
6. **`bake`** on a scene's world answers `key`, as #2010's; **`reach`** takes `{"scene", "world": "<ID>"}` in place of a
   world document and refuses a stale graph naming its source and the world's static shapes' hash now (#183's reply,
   `ok: false` or `verdict: FAIL`); **`determinism`** (`compare: "same_machine"`) also fails, naming the shape, when a
   decomposed shape's bytes differ at 1 and at 8 worker threads.
7. **The navigate tool** is #272's, run by Node with params `{form: "grid", capsule, climb, cell, shapes: true}` and
   the `built_shapes` reply's `world` as its input `from`. The hash of the world's static shapes is the graph's
   `source`. A world with no built or mesh shape writes static.shapes@1 as the merge base does; one with a built or
   mesh shape writes **static.shapes@2** as the output `shapes`.
8. **static.shapes@2's bytes**, little-endian: magic `SHPS` at 0, version u32 = 2 at 4, `source` (the graph's, 32
   bytes) at 8, `shape_count` u32 at 40; then that many shapes from 44, in ID order, each: `id` 32 bytes UTF-8 padded
   with zeros (`<body>/<n>` for a body's n-th of several), `kind` u32 at +32 (0 box, 1 sphere, 2 capsule, 3 cylinder,
   4 mesh, 5 convex), `pos` 3 f32 at +36, `rot` 4 f32 at +48, `sizes` 3 f32 at +64 (zeros for a mesh or a convex),
   the shape's source hash 32 bytes at +76 (zeros without a source), `vertex_count` u32 at +108, `triangle_count` u32
   at +112 (0 but for a mesh), then `vertex_count` points of 3 f32 from +116 and `triangle_count` triangles of 3 u32.
   The asset ends at its last shape.
9. **The validator** runs through `deep-show run`'s `validate {layout: "static.shapes@2", path}` (#415's surface). The
   twin sets the floor mesh's first triangle index to its vertex count, and the validator refuses it with `outcome:
   "refused"`, `code: "layout_refused"` and `offset` that index's byte offset.
10. **The plants.** `deep-physics` reads `DEEP_927_PLANT` (this suite clears it before each run):

    | Plant | Criterion | The wrong program |
    |---|---|---|
    | `part_from_lod1` | 3 | builds an asset part's shape from the node `<part>_LOD1` when the asset holds one; the drawn mesh stays the part's |
    | `decompose_thread_order` | 4 | the decomposer's hulls follow its worker threads' finishing order |
    | `box_axis_aligned` | 6 | `box {from}` fits the axis-aligned bounds of the source's positions in world axes |
    | `inset_declared_zero` | 7 | builds a shape's `inset` but `physics.agree` reads its inset as 0 |

    The twins of criteria 2 and 5 are documents and bytes: a world naming the old source hash, and static.shapes@2's
    bytes with a triangle index past its vertices.

### How each twin fails a right program's test

- 2: the world keeping the old hash is refused at check, naming `road`, the old and the new hash; the same world naming
  the hash now is admitted, so the refusal is the hash's.
- 3: `part_from_lod1` builds the floor from 8 × 8 quads of the same wave the 32 × 32 floor draws; between its vertices
  the coarse surface is off the drawn one by up to about 26 mm, so a down ray there fails past 1 mm.
- 4: `decompose_thread_order` gives other bytes at 8 threads than at 1, and physics.determinism fails naming `block`.
- 5: the malformed twin is refused at the bad index's offset, while the job's own asset is admitted.
- 6: `box_axis_aligned` on the crate turned 30° gives half extents of about 0.583, 0.4 and 0.51 m, 1.98 times the
  oriented box's 0.48 m³, and physics.agree fails naming `crate`.
- 7: `inset_declared_zero` leaves the box 1 cm inside the crate's faces with no inset declared, so a ray's shape hit
  comes 1 cm or more after the drawn hit and fails, naming the ray and a gap of at least 9 mm.

## Criteria and tests

| AC | ID | File | What it checks |
|---|---|---|---|
| 1 | `#927.0285ff6b` | `ac01-road.test.ts` (2) | the built road's vertices and triangles are deep-show's `geometry` of the road as f32 and u32 bytes; #251's car placed at u = k/100 on the loop, braked, after 300 steps: under 0.05 m/s, each wheel's hub, cast along the chassis's down axis in f64 against the drawn road, within 1 mm of the wheel's radius |
| 2 | `#927.b0c0473e` | `ac02-stale.test.ts` (2) | the edit changes the source hash, the bake key and the graph's source; nav.reach on the edited road refuses the old graph naming both sources; the world naming the old source hash is refused naming `road` and both hashes, the one naming the hash now admitted |
| 3 | `#927.659b562f` | `ac03-agree.test.ts` (3) | the floor built from part `floor` holds its triangles and passes 20,480 rays; the rounded crate's hull is at most 64 points, states its distance and passes; `part_from_lod1` fails naming `floor`, a ray and a gap over 1 mm |
| 4 | `#927.6a12698f` | `ac04-decompose.test.ts` (4) | 1 to 4 hulls of at most 64 points, the same bytes at 1 and 8 threads and in headless Chrome; 25 spheres at rest (under 0.05 m/s) within 1 cm of the drawn L; `decompose_thread_order`: different bytes and physics.determinism FAIL naming `block`, the real one PASS; Linux x86_64 from #520's run, else INCONCLUSIVE |
| 5 | `#927.248df7be` | `ac05-sources.test.ts` (3) | `moving`, `skinned` and `grown` refused naming each, `still` admitted; the kinds level's graph and static.shapes@1 the merge base's bytes; the level's static.shapes@2 holds the floor mesh with its source and triangles, admitted, its twin refused at the offset |
| 6 | `#927.e0f0b5de` | `ac06-fits.test.ts` (2) | the turned crate's box halves within 1 mm of 0.3, 0.4, 0.5 and passes; the chair is 5 boxes and passes; `box_axis_aligned` over 1.3 × 0.48 m³ and fails naming `crate` |
| 7 | `#927.4e31d4c8` | `ac07-inset.test.ts` (2) | `inset: 0.01` halves 1 cm less and passes; `inset_declared_zero` fails naming `crate`, a ray and a gap of at least 9 mm |

## The fixtures (`fixtures.ts`, `gltf.ts`)

Metres, y up. **The road**: a closed `curve@1` (`catmull_rom`) through 8 points (15 cos a, 0.3 sin 2a, 12 sin a), a =
k × 45°; its edit moves point 2 from z 12 to z 16. The road is an `extrude@1` of the outline (−0.2, −2), (0, −2), (0, 2),
(−0.2, 2) along it, 256 rings, `caps: none`, with no transform; world `track` holds it as body `paving`'s shape
`paving` and #251's car. **The glTF level**: node `floor`, a 20 m square of 32 × 32 quads at height 0.3 sin(x/3)
cos(z/4), `floor_LOD1` the same at 8 × 8, and `pillar`. **The rounded crate**: node `crate`, 1 × 0.8 × 0.6 m with
vertical edges rounded at 5 cm in 8 segments, 74 points. **The turned crate**: node `crate`, a 1 × 0.8 × 0.6 m box turned
30° about y in its own positions. **The chair**: nodes `seat` (0.5 × 0.05 × 0.5 m at 0.45–0.5 m) and `leg_1`..`leg_4`
(4 × 45 × 4 cm). **The L-block**: node `block`, an L of 2 × 2 m with 1 m arms, 2 m deep; drops at x ∈ {0.2, 0.5, 0.8, 1.3,
1.7}, z ∈ {0.2, 0.6, 1.0, 1.4, 1.8}, from y 3, on a ground whose top is y 0, 480 steps. **Sources**: `still` and `moving`
are `extrude@1` prisms, `moving` with the channel `slide` on `items/moving/at/pos/0`; `skinned` a `mesh.asset@1` of
#453's one-joint skinned glTF; `grown` a `mesh.logic@1` item. Each is the source of the one shape `collider` of its own world `source_0`..`source_3`, so no ID but the item's own spells it.

## Deviations, disclosed

- **"Rests"** is read as under 0.05 m/s after 300 steps (the car, braked at 4,000 N) or 480 steps (the sphere).
- **"Each wheel's contact"** is the wheel's hub pose output moved one wheel radius along the chassis's down axis, the
  point a ray-cast wheel touches; the drawn surface under it is the drawn road hit along that axis.
- **The 1.3 × volume clause** reads the planted box's half extents from `built_shapes`; that physics.agree fails it is
  asked only as a failure naming `crate`, not a ray.
- **The `mesh.logic@1` item** names a logic item the scene doesn't hold; its refusal must still name `grown`.
- **The no-built-shape clause** of criterion 5 holds at the base too: it guards bytes this change must keep.
- **Scope lines no criterion names** (deep_kinds' listing; `sphere` and `capsule {from}`; `mesh {from}` on a body that
  isn't static) aren't tested here.
