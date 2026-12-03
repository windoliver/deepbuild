# Acceptance tests for #1911: the unwrap job

These tests were written first and blind, by a job that never saw an implementation of #1911. None exists at the base (`8d10937f7`): `packages/jobs/unwrap` is missing. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1911: its scope, its fields (the `unwrap` params), six criteria and Proof line. The IDs below are the first 8 hex characters of each checkbox text's SHA-256.
- The design sections the issue links (`node scripts/design-section.mjs --issue 1911`), chiefly Asset job.
- The owner's surface brief for #1911, which covers:
  - the plug-in `packages/jobs/unwrap` (`deepbuild/unwrap`, kind `unwrap`, tool `planar-unwrap@1.0.0`, check `unwrap.charts`);
  - the params;
  - the input and output mesh;
  - the receipt;
  - how charts, exclusion, density and stretch are defined;
  - the check's exact failure messages;
  - the six plants under `DEEP_1911_PLANT`.
- At the base, for surfaces only:
  - `packages/hub/src/jobs.ts`: a failed check's reply, and outputs kept under the source `job:<kind>/<tool>#<name>` only after every check passes.
  - `packages/hub/src/evidence-access.ts` and `packages/evidence/src/index.ts`: `evidence.stored`, the store's layout and `records.jsonl`.
  - `packages/extension-host/src/job-kinds.ts`.
  - The suites `1910` (the world), `3570` (the planted tools) and `3569` (failed checks, stored outputs).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#1911.16e33ce2` | `ac1-overlap-flip-stretch.test.ts` | the chest's 12 coplanar charts with no fault, and a rerun with `cache: 'hit'` on the same hashes (the Proof); plant `overlap-and-flip` names charts 0 and 1 and the flipped face, keeping nothing; plant `stretched` names chart 1, keeping nothing |
| AC2 | `#1911.dfe357f7` | `ac2-padding.test.ts` | every pair of charts ≥ 4 px apart at 1024 px; plant `charts-touch` names two charts under the 4 px padding |
| AC3 | `#1911.906be65b` | `ac3-density.test.ts` | the 1, 2 and 4 m planes' densities within 1%; plant `own-scale` names charts 1 and 2 with their densities (32 and 16 px/m, within 1%) |
| AC4 | `#1911.ac513cce` | `ac4-items.test.ts` | four items, each with the mesh's own 6 charts, with no overlap, flip or padding fault and faces in item-major order; plant `shares-charts` names overlaps between charts of two different items |
| AC5 | `#1911.d27350da` | `ac5-fit.test.ts` | the chest at 4096 px passes; at one pixel under the smallest resolution that fits, computed here from that run's uv1, it fails naming that resolution, keeps nothing, and leaves the input's SHA-256; at the smallest resolution it passes |
| AC6 | `#1911.9d566ffb` | `ac6-degenerate.test.ts` | the degenerate mesh is done, with every face in order, the receipt's `excluded` equal to the 10 zero-area faces, and every output vertex carrying its source's positions, normals, uv0, joints and weights bit for bit; plant `drops-degenerate` fails on the face count |

| File | Holds |
|---|---|
| `helpers.ts` | the world (hub, `deep mcp`, cli socket), `deep install`, the runs, readers of the stored outputs, "kept nothing", the plants, the proof |
| `meshes.ts` | the fixtures, as generators: `chest`, `planes`, `placedFour`, `degenerate` |
| `measure.ts` | the checks this suite computes on its own from the input and the output's uv1, never from the receipt |
| `plant/` | the planted tool's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) |

The check's planted twin `padding-only` (AC1's last sentence) and `twins.json` are left to the implementer, as the brief says.

## Run them

```sh
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1911 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1911/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that runs sandboxed plug-ins and job tools through the supervisor.
- **Needs:** `ps`, and a shell that may start the supervisor's sandbox.
- **Safety:**
  - Every folder is under `/tmp/dh1911-*` and is removed after its file.
  - The hub, `deep install` and `deep mcp` run with `HOME` set to the world's temp folder, and without the caller's `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`.
  - Every process this suite starts is stopped by its PID.
  - Nothing leaves 127.0.0.1, and no model is called.
- **The proof** is written to `$TMPDIR/deep-1911-proof/`, one JSON file per test:
  - each run's outputs by hash and its receipt;
  - the chest's rerun with its `cache`;
  - the charts and densities measured here;
  - each plant's failed reply;
  - AC5's computed fit, the input's hash before and after, and what was kept.

## The world (`helpers.ts`)

`withWorld` opens the world:

1. It fails at once when `packages/jobs/unwrap` is missing.
2. It starts `deep hub run` in a temp home, with `DEEP_HUB_TEST_CONFIRM` naming a file that holds `confirmed`.
3. It opens a `deep mcp` in a project folder, spoken to as an agent's MCP client (`deep_job`).
4. It runs `deep install packages/jobs/unwrap` and expects `deep_job {op: list}` to list `planar-unwrap@1.0.0` for `unwrap`.

A run is `deep_job {op: 'run', kind: 'unwrap', tool, params: <JSON text>, inputs: [{name: 'mesh', path}]}`. A done run's `mesh` and `receipt` are read by hash from the hub's evidence store: `evidence.read` over the cli socket, then the file's bytes.

"Kept nothing" means two things after the failed run:
- no `evidence.stored` event whose record's source starts `job:unwrap/`;
- no stored file under such a source in the store's `records.jsonl` that wasn't there before.

## What this suite computes itself (`measure.ts`)

From the input mesh and the output's `uv1`, `source` and `faces`, with uv1 scaled to pixels by `resolution`:

- **Zero-area faces:** world area (each item's matrix applied) ≤ 1e-12 of the total.
- **Charts:**
  - the output faces joined through shared output vertices, leaving out the zero-area ones;
  - numbered by first output face;
  - item = first face ÷ input face count;
  - compared with the input's connected sets of coplanar faces.
- **Density:** `sqrt(Σ uv px² / Σ world m²)` per chart.
- **Stretch:** per-face area ratio against its chart's, at the 99th percentile weighted by world area.
- **Flips:** a face whose signed uv area opposes its chart's total.
- **Overlap:** boxes that touch and a pair of triangles sharing more than 1e-6 px² (polygon clipping).
- **Gaps:** the distance between bounding boxes of charts that don't overlap.
- **Smallest fit:** the ceiling of the largest uv1 coordinate in pixels. The layout in pixels doesn't depend on `resolution`, so it is read from the 4096 px run.
- **Face order:** the output has `items × F` faces, and `source` of output face `k`'s corners equals input face `k mod F`.
- **Attributes:** each output vertex's attributes equal `input[source[v]]`, compared as Float64 bits.

## The fixtures (`meshes.ts`)

- **`chest`:** a body box 1 × 0.6 × 0.5 m and a lid box 1.1 × 0.2 × 0.6 m, 24 triangles in 12 coplanar charts.
- **`planes`:** squares of 1, 2 and 4 m in z = 0, apart, two triangles each.
- **`placedFour`:** one 1 × 0.8 × 0.6 m box with these items:
  - `copy-a`: identity;
  - `copy-b`: translated;
  - `copy-mirrored`: x scaled by −1;
  - `copy-stretched`: scaled (2, 1, 0.5).
- **`degenerate`:** 19 faces.
  - 8 grid triangles, plus a fin triangle on the grid's edge (1, 4). That edge is the one edge 3 non-degenerate faces share.
  - 10 zero-area faces at input indices 1, 3, 4, 7, 9, 11, 13, 14, 16 and 18: five collinear, five with a repeated corner, interleaved with the real ones.
  - Every vertex has distinct non-trivial normals, uv0, joints and weights.

## The planted tools

`plant()` makes a plug-in at test time, as #3570's suite does:

- It reads the right tool's descriptor by importing `packages/jobs/unwrap/index.ts` and calling it with a `deep` that only records.
- It copies the tool's `run.dir` and lays `deep-1911-plant.mjs` and `deep-1911-plan.json` beside it.
- It registers the descriptor with its `tool` (`<plant>@1.0.0`) and `run.entry` changed.
- It seals the manifest with the extension host's `packageDigest` and runs `deep install`.

The entry runs the right entry with the streams handed through and `DEEP_1911_PLANT=<plant>` set. What each plant writes wrong is the right tool's to do when it sees the name (the brief's table). The kind's qualification fixture (one plane) gives no plant its condition, so every plant joins at install.

## Choices where the brief left room

- **AC1 overlap message:** either order of charts 0 and 1 is accepted. The flipped face is the first input face of the chest's chart 1.
- **AC1 stretched:** only the chart (`chart 1`) and the bound are matched. The figure isn't.
- **AC2:** every padding message must name two distinct chest charts under 4 px. The suite doesn't pin which pairs.
- **AC3:** the plant's densities are those its rule implies (chart 0's 64 px/m × 1 m / side), within 1%.
- **AC4:** "naming both items" is read as an overlap message naming charts of two different items, with ids of the mesh's items.
- **AC5:** the pass at the smallest resolution must also show no fault under this suite's own measures.
