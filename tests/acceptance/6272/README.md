# Acceptance tests for #6272: a crowned body is decomposed

Written blind, from the issue, #927's calls and the base commit `be0e43ff02`. No implementation was seen and none existed.

Read: the issue, `AGENTS.md`, `GLOSSARY.md`'s Avoid lines and the canvas word list it points to, the design's Shape section (`docs/canvas-primitives.md`, `decompose` and `physics.agree`; the issue links no section of its own), the suites of #927, its redraft #5297, #1616, #2009 and #194's AC11 redraft for style and helpers, and the base's `rigid_shapes.rs`, `agree.rs`, `decompose.rs` and the vendored hull code for the calls and for what the backend drops.

| Criterion | ID | File | What passes | What its twin fails on |
| --- | --- | --- | --- | --- |
| AC1 | `#6272.f0d2bd41` | `ac01-crowned-blocks.test.ts` | At 8 hulls `agree` at `tolerance: 0.005` is PASS on its 20,480 rays, and 9,600 rays cast by `gap.ts` read at most 5 mm between the drawn body and the listed hulls | The base's decomposer; the same body in one hull |
| AC2 | `#6272.06c7e3f9` | `ac02-ac03-cpu-time.test.ts` | 768 triangles in 768 planes give 2 to 8 hulls, within 2 s of CPU time | The base's decomposer, 9.7 s |
| AC3 | `#6272.a6f8c2b7` | `ac02-ac03-cpu-time.test.ts` | The merged car's 5,844 triangles give 1 to 8 hulls or an error issue, no trap, within 10 s of CPU time | The base's decomposer, which gives no answer |
| AC4 | `#6272.4d2f33de` | `ac04-refused-hull.test.ts`, `ac04-ac05-deep-physics.test.ts` | `check` answers `physics.hull_refused` naming `aerial#0` for a rod cut by `decompose`, and naming `aerial` for the rod typed as `convex`; a 5 cm bar is admitted both ways | The base's `out_of_range`; the plant `hull_dropped_quietly` |
| AC5 | `#6272.f3a5b618` | `ac05-shipped-bytes.test.ts`, `ac04-ac05-deep-physics.test.ts` | Four fixtures' hulls hash to the base's bytes, from `deep-physics` at 1 and 8 threads and from the shipped module | The plant `decompose_thread_order` |

## How to run

```
node scripts/throttle.mjs test --wait 15 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6272 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6272/tsconfig.json
```

`ac04-ac05-deep-physics.test.ts` builds `deep-physics` with `--features env-plants` through the helper of #927's redraft. The others need no build: they ask the module that ships with `asset.game`.

## The bodies

- **Crowned blocks** (AC1): one closed mesh, 352 triangles, 178 vertices, 316 planes, no face inside. The hull is 1.7 x 0.6 x 3.4 m and the cabin 1.1 x 0.5 x 1.7 m; each panel rises 0.03 m from its corners to its middle. The cabin's foot shares the 16 vertices of the hole in the deck, so its 16 concave edges are all at that joint. Four convex pieces of at most 60 points follow it to 0.0001 mm by `gap.ts`, so 5 mm at 8 hulls can be met.
- **Many planes** (AC2): the same two blocks at 768 triangles and 386 vertices, with a crown that puts each triangle in a plane of its own. Beside the joint's 24 concave edges it has 12 slight ones in the deck, up to 3 mm deep.
- **Rod** (AC4): a box 1 m x 0.5 mm x 0.5 mm.
- **#927's fixtures** (AC5): its suite holds only the L-block. The slot, the block and the other L are the meshes in `packages/jobs/asset-tools/fixtures/`, so all four are pinned.

## Choices beyond the contract

- The bytes "as before" were read once from the base's shipped module: SHA-256 of the hulls' points in the reply's order, through #927's `hullsOf`. They were not read from the base's native binary.
- `answer.mjs` loads the module in a process of its own, makes one `backend` call, then reads `process.cpuUsage` around the real call.
- The operating system stops that process at 40 s of CPU time, and a stopped run counts as 40 s. Over budget is INCONCLUSIVE when the load is at or above the core count, and FAIL below it. INCONCLUSIVE throws: it is never a pass.
- A refusal that names `aerial#0` names the shape too, so the text isn't asked to repeat the ID.
- A wide thin sheet isn't AC4's fixture. The backend drops a hull whose points lie almost on one line. When they lie almost in one plane but spread both ways, as in a 4 m sheet 2 mm thick, it keeps a shape with no mass and the base's `check` says nothing.

## Not tested

- `largest` in a FAIL of `agree`, and a dropped hull with a neighbor to merge into: no criterion asks for them, and the issue allows a merge there.
- The time on the reference Mac when it is quiet: a loaded reading is INCONCLUSIVE.
