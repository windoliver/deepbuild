# Acceptance tests for #6273: `simplify` on `meshoptimizer@1.3.1`

Written blind from the issue, the base commit `be0e43ff02` and a contract of surfaces the job was handed. No implementation was seen. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #6273 and what `node scripts/design-section.mjs --issue 6273` prints: the issue links no section.
- `AGENTS.md`, `GLOSSARY.md`, `tests/acceptance/{5935,1616,936-redraft-b}`.
- At the base, for surfaces only: `packages/jobs/engine/{index.ts,simplify,check}`, `packages/jobs/game/{index.ts,tool,vehicle}`, how `packages/hub/src/jobs.ts` expands a recipe's plan, and what `crates/deep-canvas-loop/src/count.rs` counts as a face of no area and as a shared edge.

## Criteria and files

| AC | ID | File | Passes | Its twin fails |
|---|---|---|---|---|
| AC1 | `#6273.cdcb1f04` | `simplify.test.ts` | the panel at 0°, 17° and 33°, each reduced to 1/2, 1/4 and 1/8 on `meshoptimizer@1.3.1`: no `simplify.shading` finding, no face of no area, no edge of three faces, one sheet with no hole | the same three panels on the base's `meshoptimizer@1.3.0`: a level has a face of no area, and the check names `degenerate_faces` |
| AC2 | `#6273.480f3574` | `simplify.test.ts` | the bent tube reduced to 1/4 on `meshoptimizer@1.3.1`: no finding, no edge of three faces, no face of no area | the same tube on `meshoptimizer@1.3.0`: an edge has more than two faces, and the check names `non_manifold_edges` |
| AC3 | `#6273.a4483689` | `hatchback.test.ts` | the game package registers no `parts.snap`, the hatchback's plan holds none and simplifies on `meshoptimizer@1.3.1`, and every step and the delivered set pass their output checks | the base, which plans `parts.snap` twice |

| File | Holds |
|---|---|
| `shapes.ts` | the panel, the tube and their .glb |
| `measure.ts` | this suite's own count of a level's faces of no area, shared edges and holes |
| `tool.ts` | a job's tool and its output check run with no hub, and the base's packages from `git archive` |
| `chain.ts` | a recipe's plan run step by step with no hub |
| `helpers.ts` | the two tools and the readings of `simplify` |
| `twins.json` | empty lists: every twin is the base's own tool |

## The meshes

- **The panel** is 1.9 m square, 40 × 40 cells, 3,200 triangles, centred on the origin and turned about its normal. At 1.9 m all three turns fail on `meshoptimizer@1.3.0`; at 1 m the straight one passes there.
- **The tube** is 1 cm in radius with 12 sides, bent through a half circle of 0.4 m in 12 rings, open at both ends, 288 triangles. Thicker or finer tubes pass on `meshoptimizer@1.3.0`.
- **The hatchback** is #1616's clean car, 6,516 triangles.

## How each value is measured

- **A face of no area** has an area of at most 1e-12 of its level's squared bounds diagonal, the check's own limit. **A shared edge** joins the same two positions in three faces or more.
- **One sheet with no hole**: vertices − edges + faces is 1. The check compares counts of open edges, and a reduced panel has fewer of them than the input, so a tool that drops its faces of no area leaves cracks the check doesn't see.
- **Reduced to a ratio**: a level holds at most 1.5 times its target's triangles, so it is nearer that target than the one twice as large. The issue lets the tool stop short and names no limit. On `meshoptimizer@1.3.0` the tube is whole again from 81 triangles for a target of 72.
- `simplify` runs with its own defaults, so only `levels` is set.

## Run them

```sh
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 15 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6273 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6273/tsconfig.json
```

Nothing has to be built. The history must hold `be0e43ff02`, which the twins' tool comes from.

## Choices beyond the contract

- **AC3 with no hub.** `chain.ts` asks the recipe's tool for its plan with the input `#plan`, runs each planned job's tool, feeds it to the next, and judges each step by the output checks its job registers. The tool of `asset.game` is found by the class it takes, so a new version of it is fine. The same car on a real hub is #1616's `vehicle-job.test.ts`, whose first test asks for `done`.
- **The hatchback's simplify steps** must all be on `meshoptimizer@1.3.1`, from the scope's "`asset.game`'s two tools move to it".

## Not tested

- The prop tool's plan: no criterion of this issue names props. #6274's suite unwraps them.
- The hatchback divided 4 and 16 times and turned, and the motorbike: the issue describes them and no criterion asks for them.
- That the receipt states where the tool stopped: the scope says it already does.
