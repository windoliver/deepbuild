# Acceptance tests for #454: the loop, no asset job may add a mesh defect

Written first and blind, from issue #454 (its Scope, six acceptance criteria and Proof line), the design sections it
links (`node scripts/design-section.mjs --issue 454`: Asset job and its "as built" notes), `AGENTS.md` and base commit
`2a80f92155`, by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull
request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

Each test name starts `AC<n> #454.<id>`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `criterionId`).

## What was read, for surfaces only

- Issue #454; its epic #310 and the issues it depends on (#453, #1911, #1914, #444) and #435 (the mesh probe), for
  surfaces only.
- `docs/canvas-primitives.md`: Asset job (its Semantics and the as-built notes of #3035, #3570, #1910, #1911, #1914,
  #1915, #1916); Asset job: modeling, simulation and render kinds (the `boolean` fields, `solver: manifold | exact`,
  `weld`, the 4,096-point test, and the #444 as-built note: `manifold-boolean@3.5.5` refuses `solver: exact` as the
  runner's, and a check may return `readings` that the hub copies into the done receipt).
- At the base: `packages/hub/src/jobs.ts` (a run's reply, its `receipt`, readings, output checks, `{status: failed,
  check, reason, receipt}`), `packages/jobs/engine` (`simplify` on `meshoptimizer@1.3.0`, `compress` on
  `gltfpack@1.3.0`, which refuses `draco`, and their checks), `packages/jobs/asset-tools` (`boolean` and
  `boolean.result`, `mesh/serve.mjs`, `mesh/boolean.mjs`, `check/solid.mjs`), `crates/deep-canvas-loop/src/count.rs`
  (geometry.shading's six defect counts and how a face is flipped or degenerate), `crates/deep-canvas-scene3d/src/
  gltf.rs` (the reader's refusals), and the private runner's `README.md`, `serve.mjs` and `plugin.mjs`.
- Suites copied and adapted, never imported: `444` (the hub world, planted tools as their own plug-ins), `453`
  (geometry.shading's counts and IDs: FaceID `<primitive>:<triangle>`, VertexID `<primitive>:<vertex>`, EdgeID
  `<VertexID>/<VertexID>`), `1914` (the treasure chest, a plant run on its own), `1988` (your files in the evidence
  store, the private runner and its plug-in).

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-defect-added.test.ts` | `#454.12d715ec` | the chest's simplify clean, then on `flip-face@1.0.0`; two cubes' union clean, then on `fin@1.0.0` |
| `ac2-compress.test.ts` | `#454.0d928a98` | the sliver chest compressed with meshopt and quantize, and with draco; the planted `quantize-cm@1.0.0` |
| `ac3-open-rim.test.ts` | `#454.34933367` | the planted `open-rim@1.0.0` |
| `ac4-probe.test.ts` | `#454.7a6842b9` | the stub `index-past@1.0.0`; the same on a hub planted with `DEEP_454_PLANT=measure-before-probe` |
| `ac5-cubes.test.ts` | `#454.feed9023` | union, intersect and difference of two cubes; the planted `base-unchanged@1.0.0` |
| `ac6-slab.test.ts` | `#454.72e20380` | the slab on `solver: manifold`; on `solver: exact`; the planted `one-cut-out@1.0.0` |
| `helpers.ts` | | the world (a real hub in a temp HOME, `deep mcp`, `deep install`), your files, `deep_job` runs, the receipt's counts, the evidence store, plants, the private runner |
| `glb.ts`, `meshes.ts` | | .glb reading and writing; the fixtures; volume, zero-area faces, open edges and their EdgeIDs |
| `plant/tool.mjs.fixture`, `plant/index.ts.fixture` | | the planted tools' one entry and their plug-in |
| `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt` | | the lane, the type-check, the run at the base |

## Run them

```sh
npm ci --ignore-scripts                  # once
scripts/lease npm run build --workspaces --if-present
PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/454 --no-file-parallelism --testTimeout=3600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/454/tsconfig.json
```

`lane.json` runs the folder alone. Each file starts its own hub in a temp HOME under `/tmp/dh454-*` (`ac4` starts a
second, planted one), installs `packages/jobs/engine` and or `packages/jobs/asset-tools`, and stops every process it
started by PID. `ac6`'s second test starts the private runner from `$DEEP_PRIVATE_RUNNER`, else
`~/.deepbuild/private-runner`, and installs the plug-in its `plugin.mjs` writes; with no runner, or one that joins no
tool to `boolean`, that test ends `BLOCKED:`, never PASS. Replies go to `$TMPDIR/deep-454-proof/`. Nothing leaves
127.0.0.1 and no model is called.

## Surface choices

The issue names the kinds, `geometry.shading`, its defects, the mesh probe and the expected values. **Every name
marked *(chosen)* is this job's choice**; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The counts in the receipt

- A job of `unwrap`, `simplify`, `compress` (with draco or quantize), `boolean`, `remesh` or `fracture` returns, in
  its reply's `receipt`, geometry.shading's six defect counts on its input and on its output as flat number readings
  *(chosen)*: `shading.input.<defect>` and `shading.output.<defect>` for each of `non_manifold_edges`,
  `non_manifold_vertices`, `inconsistent_edges`, `flipped_faces`, `degenerate_faces` and `boundary_edges` (#453's
  names). A boolean's input count is the sum over its `base` and every `with` *(chosen)*.
- The counts are in the receipt of a done reply and of a failed one *(chosen)*: a job that fails on an added defect
  still answers both counts.
- The output counts are geometry.shading's on the output as decoded: meshopt, draco and quantized positions read as
  numbers before they are counted.

### A failure on an added defect

- `{status: "failed", reason, receipt}`; the reason names each defect the output has more of and its output count
  *(chosen)*: the defect's name, then before the next `;` the count as a number on its own, as in
  `flipped_faces 0 → 1` (the tests read `\b<defect>\b[^;]*?<count>`, where the count isn't part of an ID such as `0:1`).
- It names the defect's items by geometry.shading's IDs (#453) *(chosen)*: a degenerate face as its FaceID
  (`0:80`), an open edge as its EdgeID (`0:3/0:4`), at least one of each kind it names.
- This defect check comes before `boolean.result` or a kind's other output checks, so a boolean whose output is not
  watertight fails naming the defect *(chosen order)*.

### The mesh probe

- An output the probe refuses fails the job, `{status: "failed", reason}`, the reason naming the accessor by its index
  in the output's `accessors` as `accessor <n>` or `accessors[<n>]` *(chosen)*. Its receipt holds no
  `shading.output.*` reading *(chosen: "run 0 times" is read as no output counts in the receipt)*, and neither output
  file is stored.
- The planted hub: `DEEP_454_PLANT=measure-before-probe` in the hub's environment *(chosen)* measures the output
  before it probes it; its failed reply then holds `shading.output.*` readings and its reason names the output
  (`lods`).

### The boolean's point test

- The receipt holds `boolean.tested`, the points of the 4,096 seeded that were at least 10 × `weld` from every
  operand's surface, and `boolean.disagreed`, the tested points that disagreed *(chosen names)*, in a done reply and
  in a failed one.
- A disagreeing point fails the job, the reason naming the op as `ops[<i>]` with its kind (`union`, `intersect` or
  `difference`) *(chosen)*, the op in order whose application last changed the point's expected inside, and the point
  as `(x, y, z)` in metres *(chosen)*.

### Tools

- `simplify` on `meshoptimizer@1.3.0`, `compress` with meshopt on `gltfpack@1.3.0`, `boolean` with `solver:
  manifold` on `manifold-boolean@3.5.5`, as at the base.
- `compress {mesh: draco}` runs on the one tool `packages/jobs/engine/deepbuild.json` lists for `compress` beside
  `gltfpack@1.3.0`, or on `gltfpack@1.3.0` when it lists none *(chosen)*.
- `boolean {solver: exact}` runs on the private runner's tool: the one tool the plug-in written by the runner's
  `plugin.mjs` joins to `boolean` *(chosen)*, its inputs your files in the evidence store, so nothing waits on a send
  ask.

## The fixtures

- **The chest** (1,944 triangles): #1914's two boxes, `[0, 1] × [0, 0.6] × [0, 0.5]` and its lid, each side cut 9 × 9,
  here with each side's own vertices and its flat outward NORMAL, so geometry.shading can see a flipped face; positions
  weld across sides. **The sliver chest** (1,946) replaces one cell of the box's x = 0 side with four faces around a
  point 2 mm from the cell's lower edge; face 80 is the sliver, 2 mm wide, which a quantizer of 10 bits or more over
  the chest's 1.1 m keeps.
- **The cubes**: `[0, 1]³` (`first`) and the same moved 0.5 m along x (`second`); every corner is exact in f32.
- **The block and pocket**: `[0, 1]³` (`block`) less `[0.25, 0.75]² × [0.5, 1.5]` (`pocket`).
- **The slab**: `[0, 1] × [0, 1] × [0, 0.1]` (`slab`) less four boxes `hole1`–`hole4`, 0.2 m square, centred at
  (0.25, 0.25), (0.75, 0.25), (0.25, 0.75) and (0.75, 0.75), from z −0.1 to 0.2, one `difference` op each in that
  order.

## Planted programs

Each plant is a temp plug-in whose descriptor is the right tool's own with a new name and the entry
`deep-454-tool.mjs`, laid beside the right tool's files, as #444's are. A plant is the right tool on every input but
the test's own (named by SHA-256 in its plan), so it passes its kind's qualification at install. Where the test needs
to know what a plant wrote, it runs the plant on its own first and reads its output with this suite's own code.

| Plant | Criterion | What it does | Must fail |
|---|---|---|---|
| `flip-face@1.0.0` | 1 | meshoptimizer, then reverses lod1's first face | `flipped_faces` 1, receipt 0 in, 1 out |
| `fin@1.0.0` | 1 | manifold, then a two-sided fin 0.25 m out on the first face's first edge | `non_manifold_edges` 1, receipt 0 in, 1 out |
| `quantize-cm@1.0.0` | 2 | with `{mesh: none, quantize: true}`, snaps every position to a 1 cm grid from the bounds' corner and declares `KHR_mesh_quantization` | `degenerate_faces` 1, naming `0:80` |
| `open-rim@1.0.0` | 3 | manifold, then drops every node not named by a part of `base` | `boundary_edges`, naming an open EdgeID |
| `index-past@1.0.0` | 4 | writes lod1 as the input's first face's three vertices with indices `0 1 2 0 2 3` | at the probe, naming the indices accessor, no output counts, nothing stored |
| `measure-before-probe` (hub) | 4 | `DEEP_454_PLANT` on the hub | output counts in the receipt, the reason naming `lods` |
| `base-unchanged@1.0.0` | 5 | answers the base cube's bytes as `mesh` | each op, naming `ops[0]`, the op and a point where the cube and the op differ, adding no defect |
| `one-cut-out@1.0.0` | 6 | manifold without the last op and its `with` | naming `ops[3]`, `difference` and a point inside `hole4`, adding no defect, its output closed |

Run on their own at authoring time (not in the product): meshoptimizer halves the chest to 972 triangles with no
defect, and `flip-face` gives 1 flipped face and 3 inconsistent edges; `quantize-cm` collapses exactly face 80;
manifold gives the cubes' union 1.5, intersection 0.5 and difference 0.5 m³ and `fin` one edge of four faces;
`open-rim` leaves 4 open edges; the slab comes out at the volume its f32 corners give, within 1.4e-15.

## Readings and ambiguities

- **"Passes geometry.shading on its decoded output"** (2) is read as the job done with all six counts 0 in and out:
  the chest is clean.
- **"Adds no defect, passes geometry.shading"** (5, 6) is read as no output count above its input count and the
  reason naming no defect.
- **0.084 m³ within 1e-9** (6): 0.1, 0.15 and the other corners aren't exact in f32, so no .glb holds a slab of
  exactly 0.084 m³. The test holds the output to the volume the inputs' own f32 corners give, computed in f64
  (`slabVolumeOfFloats`), within 1e-9 relative, and that volume to 0.084 within 1e-7. The cubes' corners are exact,
  so 1.5 and 0.5 are held as written.
- **Volume** is the signed volume of the output's triangles over all its nodes in world space, in f64.
- **"Points tested"**: 4,000 to 4,096 of the 4,096, since a few fall within 10 × `weld` of a surface.
- **A point the reason names** is held within 1 mm of the region where it must lie, since a reason may round it.
- **"Naming the op"** in a boolean of four `difference` ops is read as its index, `ops[3]`.
- **The simplify's levels** are one, `{ratio: 0.5}`, so its output is one mesh (`lod1`).
- No criterion runs `unwrap`, `remesh` or `fracture`; the counts in their receipts are chosen above and not tested.
