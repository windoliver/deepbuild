# #5130: convert.glb reads LWO, MDD and VTK sources and holds the .glb to them

Written blind by a job that saw only issue #5130, the design, the base commit (`59f04a7da`) and the owner's surface brief; no implementation of #5130. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- Issue #5130: its scope, three criteria and the Proof line. Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md` (Proof) and `docs/technical-design.md` (Dogfooding).
- `packages/jobs/asset-tools/index.ts`: the job `convert` (`runner: true`, output checks `convert.glb` and `convert.units`, `CONVERT_FIXTURES` with `lwo-cube`, `mdd-block` onto `fixtures/block.glb` and `vtk-sheet`, and their receipt `rows`); `check/outside.mjs` (`convertHolds`, `contentsHold`), which at the base reads these formats' outputs only as readable .glb files.
- `packages/extension-host/src/jobs.ts` `qualify` and `job-kinds.ts` (a tool runs on each fixture its descriptor's `params` take, and its receipt's `contents` must hold each fixture row once); `packages/hub/src/jobs.ts` for the answer (`status`, `check`, `reason`; `outputs` only when done, each with its `sha256`).
- `docs/evidence/1988/formats.md`: the formats' conventions and the three planted changes.
- The fixtures `fixtures/convert/cube.lwo`, `block.mdd`, `sheet.vtk` and `fixtures/block.glb`, and, for the world only, `tests/acceptance/1988-redraft-a/` and `tests/acceptance/1989-redraft-a/`.

## Criteria and files

| AC | ID | File | Test |
|---|---|---|---|
| AC1 | `#5130.89e0eb72` | `ac1-lwo-winding.test.ts` | `cube.lwo` converts on the test's honest `lwo-test-convert@1.0.0`: the job is done, and the kept .glb's 12 triangles each face the way their source polygon does once z is negated. The same source on the planted `lwo-keeps-clockwise@1.0.0` (z negated, the file's clockwise winding kept): the test's own reading finds triangles facing against their polygons, the job answers `failed` by `convert.glb`, its reason names the layer and a polygon, it keeps no output and adds no .glb to the evidence store |
| AC2 | `#5130.f6f0276a` | `ac2-mdd-frames.test.ts` | `block.mdd` onto `block.glb` converts on `mdd-test-convert@1.0.0`: the job is done, and at each of the 4 frames' times the clip `mdd`'s weights move every vertex to that frame's point (z negated) within 1e-5. On the planted `mdd-frames-reversed@1.0.0` (morph target f is frame `frames - 1 - f`): the job answers `failed` by `convert.glb`, naming a frame, with no output and no new .glb |
| AC3 | `#5130.474b97bb` | `ac3-vtk-strip.test.ts` | `sheet.vtk` (2 quads, a 6-point strip, a line) converts on `vtk-test-convert@1.0.0`: the job is done, and its 8 triangles each face their cell's way. On the planted `vtk-strip-unalternated@1.0.0` (every strip triangle (i, i+1, i+2)): the job answers `failed` by `convert.glb`, naming the cell, with no output and no new .glb |

| File | Holds |
|---|---|
| `formats.ts` | readers of LWO2 (`TAGS`, `LAYR`, `PNTS`, `POLS FACE`, `PTAG SURF`, `SURF COLR`), MDD (big-endian frame and point counts, frame times, frames of points) and ASCII legacy VTK `POLYDATA` (points, cells numbered as VTK numbers them: vertices, lines, polygons, strips; point normals and texture coordinates) |
| `convert.ts` | the test's honest converters, each writing a .glb and a receipt whose `contents` hold the fixture rows, and the three planted ones, each differing in the one way its criterion names |
| `figures.ts` | the test's own reading of each criterion's figure from the source and the .glb |
| `glb.ts` | a .glb reader and writer, triangles, weights sampled at a time, morphed positions |
| `helpers.ts` | the world: a real hub in a temp home, `deep mcp`, `deep install` of asset-tools, the source files seeded in the evidence store with a license, the converters served by the test process on 127.0.0.1 and installed as one plug-in of two tools, `deep_job` convert runs and the BLOCKED reasons |

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5130 --no-file-parallelism --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/5130/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a real hub and installs asset-tools and a plug-in. Every folder is under `/tmp/dh5130-*` and removed after the file; every process it starts is stopped by its PID; the converters are a server of the test process on 127.0.0.1. Nothing leaves the machine, no model is called, and the private runner isn't needed. A missing CLI build or `deep-hook`, a hub that doesn't start or a `deep mcp` that refuses to start ends the test with an error starting `BLOCKED:`, never PASS.

## Choices where the issue left room

1. **Honest and planted in one test.** Each test runs the honest convert first (done, figure met), then the planted one (failed). At the base `convert.glb` passes the planted .glb, so each test fails there at the `failed` assertion.
2. **Qualification.** `deep install` runs each tool on its format's fixture, which is the very file the test converts. So the planted tool answers qualification with the honest converter and turns planted only after the install succeeds and both tools are listed; the test asserts the install exit 0 first. The honest and planted tools are two tools because the job key holds the tool, so a second run of one tool on the same source could be a cache hit.
3. **"Faces the way its source polygon does once z is negated"**: the polygon's Newell normal from the file's points (for the cube, the LWO spec's first-edge × last-edge normal), z negated; each .glb triangle's (b − a) × (c − a) has a positive dot product with it. Triangles are matched to polygons by their corners, each the source point with z negated within 1e-6; the cube's 6 quads make 12.
4. **"Naming the layer and a polygon"**: the reason matches `layer <n>` or the layer's name `cube`, and `polygon <n>`.
5. **MDD**: vertex i of the .glb's mesh is the MDD's point i (the onto's vertex order). At each frame's time from the file (0, 0.5, 1, 1.5 s), weights are sampled LINEAR or STEP, and base + Σ weight × target is within 1e-5 of the frame's point with z negated, per component. "Naming the frame": the reason matches `frame <n>`.
6. **VTK "its cell's way"**: a polygon's Newell normal; a strip's way is its first triangle's (p0, p1, p2), as VTK alternates the rest to match it. No `up` param is given, so positions are the file's. "Naming the cell": the reason matches `cell <n>` or `strip <n>` (the strip is cell 3 in VTK's numbering, cell 2 in file order, strip 0 in its section).
7. **"Fails"**: `status: failed` with `check: convert.glb` (the Proof line), no `outputs`, and the set of .glb files in the evidence store (first four bytes the binary glTF magic) unchanged by the run.
8. The honest .glb's figure is read from the bytes the evidence store kept under the answer's `outputs.mesh.sha256`; the planted .glb's from the bytes the test's server answered.

## What wasn't used

LWOB, VTK BINARY and 5.1, `up`/`unit_scale`, LWO images, and the out-of-product probe `docs/evidence/1988/formats.md` describes; the honest and planted converters read only what the fixtures hold.
