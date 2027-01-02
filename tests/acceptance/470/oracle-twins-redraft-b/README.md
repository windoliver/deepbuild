# Second blind redraft of #470's oracle twins

Written blind at base `e3f262d5db` from issue #470, `node scripts/design-section.mjs --issue 470` (Asset job: tessellate),
`AGENTS.md` and the upstream oracle list `oracle-tests/issues/470.md` with its vendored tests, read only. No code was
ported; each rule is stated here in this suite's own words.

These are planted-twin self-tests of a small judge (`judge.ts`): synthetic `.glb` bytes built in memory, float32
positions, nodes placed by `matrix` or translation/rotation/scale, walked from the scene. No process runs and no file
is written.

## Sources

- AC2: OCCT's `TrimmedCylinder_RespectsUVRangeAndDeflection` (every mesh node on the exact surface within OCCT's
  confusion tolerance, every triangle's centroid within the deflection) and the design's `error.measured`, the largest
  distance from each triangle's centroid and edge midpoints to the exact surfaces, with the volume bound
  `exact.accuracy × exact.volume + error.measured × exact.area`.
- AC9: OCCT's assembly graph tests (several occurrences of one part kept as one shared product; placements composed
  through nesting) and the design's `assembly: keep` (one node per occurrence, placed by the file's transforms, one mesh
  per distinct part that its occurrences share).

## Readings where the design is silent

- On the exact surface means within 1e-7 m (OCCT's confusion, read as metres) plus half a float32 step of the vertex's
  largest coordinate (2^-23 of it), since a .glb holds positions as float32.
- The judge measures `error.measured` itself from the mesh and never reads it from the report: the design says no
  success status is trusted. The target is the param `error` in metres (0.001).
- A placement is within 1e-9 m when each corner of the part's mesh bounds, placed by the node's world transform, lies
  within 1e-9 m of the same corner placed by the file's transform.
- Part nodes are the nodes that carry a mesh; an assembly node carries none.
