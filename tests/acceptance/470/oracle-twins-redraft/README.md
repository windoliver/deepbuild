# Oracle twins for #470, blind redraft

Written blind from issue #470, the design sections it links (Asset job, Geometry audit: scenes, and in
`docs/canvas-primitives.md` the tessellate Fields and Semantics and "As built (#469)"), `AGENTS.md`, base commit
`e3f262d5db`, the upstream oracle map for #470 and the two failing lines of the first draft. No implementation,
other suite, branch or pull request was read. The implementing agent doesn't edit these files.

For each criterion with an upstream test, `judge.ts` holds the upstream rule applied to a tessellate job's outputs
(the `.glb` mesh, float32 positions, nodes placed by `matrix` or by translation, rotation and scale, and the report's
parts), and `twins.test.ts` shows a right synthetic output, worked out by hand, passing it and a planted wrong output
failing it for the reason the criterion names. Nothing is copied from upstream, so there is no `vendor/`.

| Criterion | Upstream rule | Right | Planted wrong |
|---|---|---|---|
| AC1 `#470.9198a8e2` | OCCT `TrimmedCylinder_RespectsUVRangeAndDeflection`, `tests/mesh`: every node on the exact surface, centroids within the deflection | servo: case box and 48-segment shaft, error.measured = 5 mm (1 − cos π/48), one named part each | 8-segment shaft past its target; both bodies merged into one part |
| AC2 `#470.d36f8a60` | the same, plus usd-brep's mesh volume against its exact mass properties | `box.brep`'s 2 × 3 × 4 mm box; a 48-segment cylinder closed across its seam | one box vertex 10 µm off its faces; the seam column of side triangles left out |
| AC3 `#470.fc00aa48` | OCCT `tests/mesh/end`: a face left without triangulation is an error; usd-brep refuses a partial mesh | failed, naming `case` and `f3`, no mesh | succeeded with a partial mesh; failed without naming the face |
| AC7 `#470.d1b8d15f` | usd-brep's circular cap areas against πr² | `plate_with_hole.brep`: 6 × 4 mm less a 1 mm hole, area (24 − π) mm², volume 0, accuracy 1e-6, through each tool | usd-brep's default accuracy 1e-3 with a 1.4% area; area taken from a 32-gon hole |
| AC8 `#470.44476422` | the two tools held to each other on the shared corpus | occt at 48 segments and usd-brep at 64 agree | usd-brep's exact.volume 0.5% off while claiming 1e-6 |
| AC9 `#470.16f44991` | OCCT `DAGSharing_MultipleOccurrencesSamePart`, `GlobalPlacement_DeepNesting` | keep: bracket and four bolts, one shared bolt mesh, the fourth turned 90° about Z; flatten: one node of five primitives | four bolt meshes; the fourth bolt unturned; a keep-shaped output under flatten |

## Readings where the design is silent

- Vertices are on the exact surface within 1e-10 m (OCCT's confusion, 1e-7 mm) plus the float32 rounding of the
  node's positions; the report's error.measured may not be below what the mesh shows, less that rounding.
- `error: 0.001` is a ratio of the body's bounds diagonal, the Fields default.
- The sheet plate's expected volume is 0, held to exact.accuracy × area^1.5.
- The two meshes' volumes agree within the larger of the two parts' volume bounds.
- "At the file's placements within 1e-9 m": each occurrence relative to the first of its part within 1e-9 m exactly,
  and each occurrence's B-rep vertices within 1e-9 m plus float32 rounding of a mesh vertex.
- Flatten's named parts are the one node's primitives, one per body, with the report's parts named and unique.

## Run them

Not run by this job: the machine's rule for this job was to run nothing built or tested.

```sh
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/470/oracle-twins-redraft
node node_modules/typescript/bin/tsc -p tests/acceptance/470/oracle-twins-redraft/tsconfig.json
```
