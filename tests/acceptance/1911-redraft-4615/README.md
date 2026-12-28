# Acceptance tests for #1911, redrafted for #4615: the unwrap reads and writes binary glTF

A blind redraft of #1911's six criteria, written from the issues, the design and the base commit (`9ed09eace`) only, by a job that never saw an implementation of #4615. At the base the unwrap reads its mesh as JSON, so every test here fails there: the .glb input is not a mesh the base tool reads. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1911: scope, fields (`unwrap {uv, texel_density, padding, resolution, rotate_charts, by_material}`), its six criteria and its Proof line. The IDs below are the first 8 hex characters of each checkbox text's SHA-256 (trimmed, whitespace collapsed, `- [ ] ` dropped).
- Issue #4615: unwrap's input and output become .glb, uv1 as `TEXCOORD_1`, `unwrap.charts`'s checks unchanged.
- `docs/canvas-primitives.md`, Asset job and its "As built (#1911)" paragraph (`node scripts/design-section.mjs --issue 1911` prints nothing for a closed issue).
- The owner's surface brief for #4615: items are the default scene's nodes that place a mesh (id: the node's `name`, else `node <index>`); faces are the mesh's primitives' triangles in order, counted across primitives; the output keeps the nodes, gives each item its own mesh holding the input's primitives, carries every input attribute byte for byte, adds `TEXCOORD_1` (FLOAT VEC2) and `_SOURCE` (FLOAT SCALAR, the input vertex in the same primitive), keeps excluded faces in place at uv1 (0, 0), and names no material; the receipt is unchanged.
- For surfaces only, at the base: `packages/hub/src/jobs.ts` (a run's reply, a failed check's `check` and `reason`, nothing kept), `packages/extension-host/src/jobs.ts` (a job tool reads `{params, inputs}` with inputs in base64 on stdin and writes `{outputs}` on stdout), `packages/jobs/unwrap/deepbuild.json` and `index.ts` (the registered tool's `run: {dir, entry}`, and that a receipt's `chart` is an id), and the suite `1912` (the world, plants; its helpers are copied, since suites don't import each other). The .glb writer and reader are written from the glTF 2.0 layout, not copied.
- Not read: `tests/acceptance/1911/`, `packages/jobs/unwrap/tool` and `check`, any pull request or diff.

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1911.16e33ce2` | `ac1-chest-charts.test.ts` | the chest (a body box and a lid box, 24 faces) at 64 px/m into 512 px: 12 charts, no flipped triangle, no overlap, stretch at the 99th percentile ≤ 0.25, every chart's density within 10% of 64, stored, and a rerun a cache hit on the same hashes (the Proof); plant `overlap-and-flip` fails `unwrap.charts` naming both overlapping charts and the flipped face, keeping nothing; plant `stretched` fails naming the stretched chart, keeping nothing |
| AC2 | `#1911.dfe357f7` | `ac2-padding.test.ts` | the chest at padding 4: every two charts ≥ 4 px apart at 512 px; plant `charts-touch` fails naming both charts closer than 4 px, keeping nothing |
| AC3 | `#1911.906be65b` | `ac3-density.test.ts` | planes of 1, 2 and 4 m at 64 px/m: three charts whose densities agree within 1%; plant `own-scale` fails naming a chart more than 10% off 64 px/m and a number within 1% of its density, keeping nothing |
| AC4 | `#1911.ac513cce` | `ac4-placed-copies.test.ts` | one 0.5 m box placed by four nodes (plain, mirrored by scale −1 in x, scaled (1, 2, 0.5), moved): the output keeps the four nodes' names and world matrices, each places its own mesh, output face k is input face k mod 12 of item ⌊k ÷ 12⌋, every item has charts, and no two charts overlap in uv1; plant `shares-charts` fails naming both items whose charts lie over each other, keeping nothing |
| AC5 | `#1911.d27350da` | `ac5-fit.test.ts` | the chest at 64 px/m into 64 px fails `unwrap.charts`, keeps nothing, and the input file's hash is unchanged; the reason names a resolution N at which the same job is done with uv1 inside the unit square, while N − 1 fails |
| AC6 | `#1911.9d566ffb` | `ac6-degenerate.test.ts` | a unit box with a fin on one of its edges (three faces on one edge) and a quad in a second primitive, with 10 zero-area faces among both primitives' faces (repeated corners and collinear corners), every vertex with distinct `NORMAL` (FLOAT), `TEXCOORD_0` (normalized UNSIGNED_SHORT), `JOINTS_0` (UNSIGNED_BYTE) and `WEIGHTS_0` (normalized UNSIGNED_BYTE): done, all 25 faces in order in their own primitives with each corner's `_SOURCE` the input corner, the 10 listed in the receipt's `excluded` and at uv1 (0, 0), and every output vertex's POSITION, NORMAL, TEXCOORD_0, JOINTS_0 and WEIGHTS_0 bytes equal to its source's, in the same accessor type, component type and normalization; plant `drops-degenerate` fails naming 25 and the count it wrote, keeping nothing |

| File | Holds |
|---|---|
| `helpers.ts` | the world (hub, `deep mcp`, cli socket), `deep install` of the unwrap, job runs, stored outputs, "kept nothing", the plants, a plant run on its own, chart ids, the proof |
| `glb.ts` | a .glb writer (JSON chunk and one BIN chunk) and reader: accessors, node world matrices, items, faces per item |
| `measures.ts` | charts (faces joined through shared output vertices), flips, overlaps, chart distances in px, area stretch, density, the extent |
| `fixtures.ts` | the chest, the three planes, the box placed four times, the fin box |
| `plant/` | the planted tool's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) |

`twins.json` is left to the implementer: AC1's last sentence (a job that checks only the padding between charts passes the first stub and fails this test) is a check twin the implementer supplies.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1911-redraft-4615 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1911-redraft-4615/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs the plug-in and job tools through the supervisor in the platform sandbox.
- **Needs:** `ps`, and a shell that may start the supervisor's sandbox.
- **Safety:**
  - Every hub folder is under `/tmp/dh1911r-*` and is removed after its file.
  - The hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder, and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; a plant run on its own gets only `PATH`, `HOME` (its own folder) and `DEEP_TARGET_TRIPLE`, as the supervisor gives a tool.
  - Every process this suite starts is stopped by its PID.
  - Nothing leaves 127.0.0.1, and no model is called.
- **The proof** is written to `$TMPDIR/deep-1911-redraft-4615-proof/`, one JSON file per test: the outputs by hash, the chest's rerun with its `cache`, the measures, and each plant's failed reason.

## Choices where the brief left room

- **Every measure is read from the output .glb**, its stored `TEXCOORD_1` floats and `POSITION`s under each item's world matrix, never from the receipt. The receipt is read only for what the criteria name in it: AC6's `excluded`, and chart ids.
- **Chart ids.** A failure names charts by id, and a receipt's `chart` is that id. A planted tool's output is never stored, so each plant test also runs the planted entry once on its own, as the supervisor does (`{params, inputs}` on stdin, `{outputs}` on stdout), measures what it wrote, and takes the id of a chart from that run's own receipt: the chart of the same item holding the chart's first face. The hub's run of the same plant on the same bytes must then name what was measured.
- **Naming a number** (a chart id, a face, a count) means the reason holds it with no digit or decimal point on either side; an item is named by its id as a substring.
- **Flipped** is a face whose uv1 winding differs from the winding of most of its item's faces, so the test holds whichever axis convention the tool's uv1 uses; a right unwrap has none.
- **Area stretch** of a face is |uv1 area in px² ÷ (placed area × texel_density²) − 1|; the 99th percentile is nearest-rank over the faces that aren't zero-area.
- **Density** of a chart is √(its uv1 area in px² ÷ its placed area), in px/m.
- **Overlap** is two triangles of different charts whose interiors meet by more than 1e-6 in uv1; touching is not overlap. **Distance** between charts is the least distance between their triangles, in px at `resolution`; the right tool's charts may lie 1e-3 px inside `padding` for float32 rounding.
- **Zero-area** faces are those whose placed area is at most 1e-12 of their item's total, as the "As built" paragraph says; the fixture's are exactly zero.
- **AC4, "unwrapped for a bake"** names no param of its own: every unwrap gives each item its own charts, so the job runs with the same params as the others.
- **AC5, the smallest resolution that fits:** density and padding are in px, so the tool's layout in px doesn't depend on `resolution`; the test takes the integers the reason names above 64, smallest first (at most three), runs the job at each until one is done, checks its uv1 lies inside the unit square, and that one less fails.
- **Params** are given in full (`padding`, `rotate_charts: true`, `by_material: false`) so the hub's run and a plant's own run get the same object.
