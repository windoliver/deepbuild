# Blind redraft B of #5130's LWO criterion: the cube's triangles face their polygons' way once z is negated

Written blind by a job that saw only issue #5130, the design and the base commit (`1920885bc`); no implementation of #5130 and no earlier draft. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

This folder covers one criterion of #5130, the LWO one. The MDD and VTK criteria are not tested here.

## What was read

- Issue #5130: scope, its three criteria and the Proof line ("each format's fixture converted and checked by `convert.glb`, and each planted converter's job answering `failed`"). The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).
- `AGENTS.md` (Proof) and `docs/technical-design.md` (Dogfooding).
- `packages/jobs/asset-tools/index.ts`: the job `convert` (`runner: true`, output checks `convert.glb` and `convert.units`), its `CONVERT_FIXTURES` (`lwo-cube` with rows object `cube`, materials `Red` and `Blue`; `lwo3-panel` with none); `check/outside.mjs` (`convertHolds`, `contentsHold`) for what `convert.glb` reads at the base.
- `packages/extension-host/src/jobs.ts`: `qualify` (each fixture whose params a tool's descriptor takes runs on it, and its `rows` must each match one row of the receipt's `contents`), `runTool` and `hostCall` (a tool at `run {url}` gets one POST of `{params, inputs}`, each input in base64, and answers `{outputs}` the same way, or 422 `{refused}`).
- `packages/hub/src/jobs.ts`: the answer (`status`, `check`, `reason`; a failed answer has no `outputs` and nothing is kept).
- `docs/evidence/1988/formats.md`: LWO is left-handed with +Y up, so z is negated and the file's clockwise polygons are reversed.
- `tests/acceptance/1988-redraft-a/` for the world (a real hub in a temp home, `deep mcp`, `deep install`, a plug-in tool joined to `convert` at `run {url}`).
- The fixture `packages/jobs/asset-tools/fixtures/convert/cube.lwo` (LWO2: one layer `cube`, 8 points, 6 quads, surfaces `Red` and `Blue` by PTAG) and `panel-lwo3.lwo` (LWO3, which qualification also runs).

## Criterion and files

| ID | Criterion | File | Test |
|---|---|---|---|
| `#5130.89e0eb72` | The LWO cube fixture converts to a .glb whose every triangle faces the way its source polygon does once z is negated; a planted convert that keeps the file's clockwise winding fails, naming the layer and a polygon | `lwo-winding.test.ts` | `cube.lwo` converts on the honest `lwo-reversed@1.0.0`: `done`, and the kept .glb, read from the evidence store, has 12 triangles, each on one of the layer `cube`'s 6 polygons (z negated), 2 per polygon covering its area, each facing along its polygon's normal with z negated. Then on the planted `lwo-kept-clockwise@1.0.0`: the .glb it wrote faces against every polygon by the same reading, and the run answers `failed` at check `convert.glb`, its reason naming the layer and a polygon, with no `outputs` and no .glb added to the evidence store |

| File | Holds |
|---|---|
| `lwo.ts` | an LWO2/LWO3 reader written from the LWO spec (TAGS, LAYR, PNTS, POLS FACE, PTAG SURF, SURF COLR; LWO3's sub-chunk sizes are 4 bytes), a polygon's Newell normal, z negation |
| `glb.ts` | a .glb writer and reader, and every triangle of the default scene in world space with its front-face normal (the winding flips under a node transform of negative determinant, as glTF says) |
| `convert.ts` | the two converters (each layer a node and mesh by its name, points with z negated, one primitive per surface, each polygon fanned after reversing it, or kept as listed for the planted one; receipt `contents` rows for each layer and surface) and the test's own reading of facing per polygon |
| `helpers.ts` | the world: a hub in a temp home, `deep mcp`, `deep install` of asset-tools, the test process's tool server on 127.0.0.1, each tool's plug-in and install, `deep_job` runs, the evidence store's .glb files, the BLOCKED reasons |

## Choices where the issue left room

1. **"Faces the way its source polygon does once z is negated"**: a polygon's facing is its Newell normal over its points in the file's order; LWO's visible side is the one its points run clockwise from, in a left-handed frame, which is that normal. Once z is negated it is that normal with z negated. A triangle's facing is its counter-clockwise front-face normal in world space. They must agree within a cosine of 1 − 1e-6. For the cube that is outward on every face.
2. **Which polygon a triangle comes from**: its three corners, each matched to a source point with z negated within 1e-5 of the cube's size, are three corners of one polygon. Every triangle must have one, and each polygon must be covered by triangles whose area is its own within 1e-6, so an empty or partial .glb can't pass.
3. **"Naming the layer and a polygon"**: the reason matches `\bcube\b` or `layer 0` / `layer 1` (the LAYR number or its one-based place), and `polygon <n>`.
4. **"Fails"**: `status: failed` with `check: convert.glb`, no `outputs`, and the set of .glb files in the evidence store unchanged by the run.
5. **The planted tool answers qualification honestly**: it converts as the honest one until both installs succeed; the test then arms it, so only the test's own run keeps the winding. Its own .glb is read too, to show the plant is wrong by the criterion's figure, before the check is asked about it.
6. **The tools join `convert`** with params taking `from: lwo` only, so qualification runs them on `lwo-cube` and `lwo3-panel`; both converters read LWO3 for that reason. LWOB is refused (422), as no fixture here needs it.

## Run it

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5130-redraft-b --no-file-parallelism --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/5130-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone: the file starts a real hub whose checks run in the sandbox. Every folder is under `/tmp/dh5130rb-*` and removed after the file; every process it starts is stopped by its PID; the tool server is the test process's own, on 127.0.0.1. Nothing leaves the machine and no model is called. A missing CLI build or `deep-hook` ends the test with an error starting `BLOCKED:`, never PASS.

## Expected on the base

At `1920885bc`, `convert.glb` checks an LWO output only as a readable .glb with its buffers, so the planted run answers `done` and the test fails at the assertion that it answers `failed`.
