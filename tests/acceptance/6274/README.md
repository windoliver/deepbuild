# Acceptance tests for #6274: `unwrap` on `xatlas@1.1.0`

Written blind from the issue, the base commit `be0e43ff02` and a contract of surfaces the job was handed. No implementation was seen. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #6274 and what `node scripts/design-section.mjs --issue 6274` prints: the issue links no section.
- `AGENTS.md`, `GLOSSARY.md`, `tests/acceptance/{5935,1616,936-redraft-b}`.
- At the base, for surfaces only: `packages/jobs/unwrap/{index.ts,xatlas,check}` and `packages/jobs/game/{index.ts,tool}`.

## Criteria and files

| AC | ID | File | Passes | Its twin fails |
|---|---|---|---|---|
| AC1 | `#6274.c1c7b5fd` | `rounded.test.ts` | each of the four meshes on `xatlas@1.1.0`: no `unwrap.charts` finding, every chart within 10% of 200 px/m and 0.25 stretch, every face in a chart | the same four on the base's `xatlas@1.0.0`: a chart is past one of the two limits and the check names it |
| AC2 | `#6274.f6f383f3` | `dense.test.ts` | the simplified hatchback on `xatlas@1.1.0`: every face of area in exactly one chart, and no `unwrap.charts` finding | the same mesh on `xatlas@1.0.0`: `xatlas left face … out of every chart` |
| AC3 | `#6274.c6f518ab` | `props.test.ts` | each prop of #936 on `xatlas@1.1.0`: no finding, and its uv fill isn't under the one `xatlas@1.0.0` gives | the three-material crate laid out at 0.91 of the density: the check passes it, and its fill is under |

| File | Holds |
|---|---|
| `shapes.ts` | the four meshes |
| `meshes.ts` | their .glb and atlas sizes, the dense hatchback, and #936's props with the `unwrap` step the base's `asset.game` plans for each |
| `measure.ts` | this suite's own charts, density, stretch, uv fill and faces in no chart |
| `helpers.ts` | the two tools |
| `twins.json` | empty lists: every twin is the base's own tool or an input |

The runner, the .glb writer and the recipe's plan come from `tests/acceptance/6273/{tool,shapes,chain}.ts`.

## The meshes

All are unwrapped at 200 px/m with 4 px of padding. The readings on `xatlas@1.0.0` are this suite's own.

| Mesh | Sizes | Triangles | Atlas | On `xatlas@1.0.0` |
|---|---|---|---|---|
| fine sphere | radius 0.5 m, 36 rows by 72 columns | 5,040 | 1,024 px | stretch 0.282 |
| box with soft edges | 1 × 0.6 × 0.4 m, edges rounded to 0.19 m in 10 steps | 2,028 | 512 px | stretch 0.276 |
| wheel | radius 0.35 m, 0.12 m wide, 32 sides, a dished face and round shoulders | 1,408 | 512 px | a chart at 242 px/m |
| waved sheet | 1 m square, 48 × 48 cells, two waves each way, 0.1 m high | 4,608 | 512 px | stretch 3.652 |
| simplified hatchback | #1616's car as one mesh, each triangle divided into 16 (104,256), reduced by the base's `meshoptimizer@1.3.0` | 28,500 | 2,048 px | refused |

## How each value is measured

- **A chart** is the faces that meet at a corner with the same position and the same uv1.
- **Density** is the square root of a chart's uv area over its world area, in px of the atlas. **Stretch** is each face's own ratio beside its chart's, the larger over the smaller less one, at the 99th percentile by area. The limits, 10% and 0.25, are the issue's.
- **A face in no chart** has more than 1e-12 of the mesh's area and isn't in exactly one chart of the receipt.
- **Uv fill** is the share of the unit square the uv1 covers.

## Run them

```sh
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 15 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6274 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6274/tsconfig.json
```

Nothing has to be built. The history must hold `be0e43ff02`, which the twins' tools come from.

## Choices beyond the contract

- **Fill within 5%.** `xatlas@1.0.0` rounds a chart up to whole pixels, so its charts are a little denser than asked: the bracket's, the smallest, by up to 2%, which is 4% of its fill. A tool that keeps the density asked for covers that much less, so a fill counts as kept from 0.95 of the base tool's.
- **The props** are the crate of 48,000 triangles, the three-material, low-fill and sealed-box crates, the door and the bracket. Each is unwrapped with the density and atlas the base's `asset.game` plans for it, after the remesh it plans for the first. #936's characters aren't props.
- **AC2 asks for the check too**, in a test of its own. The issue's complaint is a uv1 its own check refuses, and the hub keeps nothing whose output check fails. The mesh holds needles with next to no area, so this asks that none is flipped or left as a chart of its own at another density. #1616's own way of laying faces out, tried on it at the base, has 28 flipped faces and 123 charts off a limit.

## Not tested

- The issue's second way, moving `asset.game`'s props off `xatlas`: the contract settles on the new version.
- A limit on how many charts a mesh is cut into: the issue names none. The four atlases are 12% to 27% covered, which leaves room to split.
