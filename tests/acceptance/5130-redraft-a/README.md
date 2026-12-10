# Blind redraft A of #5130's LWO criterion: the cube's triangles face as its polygons do once z is negated

Written blind by a job that saw only issue #5130, the design, the base commit (`1920885bc`) and the owner's surface brief; no implementation of #5130 and no earlier draft. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This folder covers one criterion, the LWO one. The MDD and VTK criteria are not tested here.

## What was read

- Issue #5130: scope, the three criteria and the Proof line ("each format's fixture converted and checked by `convert.glb`, and each planted converter's job answering `failed`").
- `AGENTS.md` (Proof) and `docs/technical-design.md` (Dogfooding, Repo guards).
- The surfaces at the base: `packages/jobs/asset-tools/index.ts` (job `convert`, `runner: true`, output checks `convert.glb` and `convert.units`, input check `convert.side`, `CONVERT_FIXTURES` with `lwo-cube` and its receipt rows `object cube`, `material Red`, `material Blue`, and `lwo3-panel`); `packages/jobs/asset-tools/check/outside.mjs` and `formats.mjs` (what `convert.glb` reads at the base: for LWO, only a readable .glb and its receipt's `contents`); `packages/jobs/asset-tools/fixtures/convert/cube.lwo` and `panel-lwo3.lwo`; `qualify` in `packages/extension-host/src/jobs.ts` and `takes` in `job-kinds.ts` (a fixture runs on each tool whose params take it, a tool at `run {url}` is one POST of `{params, inputs}` answered `{outputs}`, and `GET /report` before a run); `packages/hub/src/jobs.ts` (a failed answer is `{status: failed, check, outcome, reason, receipt}`, no `outputs`, nothing kept); `docs/evidence/1988/formats.md` (LWO is left-handed with +Y up: z negated, clockwise polygons reversed).
- `tests/acceptance/1988-redraft-a/`, for the world it builds (a real hub in a temp home, `deep mcp`, `deep install` of asset-tools, a plug-in tool joined to `convert` at `run {url}` on 127.0.0.1).

## Criterion and file

| ID | File | Test |
|---|---|---|
| `#5130.89e0eb72` | `ac1-lwo-winding.test.ts` | the fixture `cube.lwo` (layer `cube`, 8 points, 6 quads, surfaces Red and Blue) converts on an honest `lwo-reversed@1.0.0` to `done`, and the kept .glb, read from the evidence store by its sha256, holds 12 triangles, 2 for each quad, each facing the way its source polygon does once z is negated; the same file on the planted `lwo-keeps-cw@1.0.0`, whose .glb's 12 triangles each face against their polygon, answers `failed` with check `convert.glb`, a reason naming the layer and a polygon, no `outputs`, and no new .glb in the evidence store |

| File | Holds |
|---|---|
| `helpers.ts` | the world: a real hub in a `/tmp/dh5130ra-*` home, your source file seeded in its evidence store with a license, `deep mcp`, `deep install` of asset-tools, the test's own tool server on 127.0.0.1, the plug-in that joins its tools to `convert`, `deep_job` runs, and the evidence store's .glb files |
| `lwo.ts` | an LWO2 and LWO3 reader (TAGS, LAYR, PNTS, POLS FACE, PTAG SURF, SURF COLR), the converter both tools use, and the test's reading of each triangle's facing against its source polygon |
| `glb.ts` | the converter's .glb writer, and a .glb reader giving every triangle in world space with its front-face winding |

## Choices where the issue left room

1. **The converters are the test's own.** The private runner isn't on this machine, so the test serves both tools from its own process at `run {url}` on 127.0.0.1, written from the LWO spec: each layer a node and mesh named for the layer, positions with z negated, one primitive per surface, each surface a material with its `COLR` as base colour, and a receipt listing the layer and each surface in `contents`. The honest tool reverses each polygon's points and fans them; the planted one differs only in keeping the file's order. Both read LWO3 as well, since `deep install` qualifies them on `lwo3-panel` too.
2. **The planted tool answers qualification honestly.** It converts honestly until `deep install` has succeeded and both tools are listed on `convert`; only then is it armed. The test asserts the install succeeded.
3. **"Faces the way its source polygon does once z is negated"**: a polygon's front in the file is its Newell normal as read from the file's numbers (clockwise seen from the front, in a left-handed frame); with z negated that normal is (nx, ny, −nz). A .glb triangle's front is the right-hand cross of its world-space corners, counter-clockwise as glTF draws them, swapped where its node's world matrix mirrors. Each triangle is matched to its polygon by its corners, with z negated back, against the layer's points within 1e-5; it faces that way when the cosine between the two normals exceeds 0.999. The honest .glb also has a positive signed volume, so it faces out.
4. **"Naming the layer and a polygon"**: the reason matches `cube` or `layer 0`, and `polygon <n>`. The source is stored under the name `fixture.lwo`, so `cube` in the reason can only be the layer's name.
5. **"Fails"**: `status: failed` with `check: convert.glb` (not `refused`), no `outputs`, and the set of .glb files in the evidence store unchanged by the planted run.
6. **One test.** The honest and planted halves are one test, so it fails at the base at an assertion: there the planted run answers `done`, since `convert.glb` reads LWO output only as a readable .glb.

## Run it

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5130-redraft-a --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/5130-redraft-a/tsconfig.json
```

The test starts one hub. Its folders are under `/tmp/dh5130ra-*` and removed after it; every process it starts is stopped by its PID; the tool server is a server of the test process on 127.0.0.1. Nothing leaves the machine and no model is called. A missing CLI build or `deep-hook` ends the test with an error starting `BLOCKED:`, never PASS.
