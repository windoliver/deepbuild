# deep-tangents

## What it is for

MikkTSpace tangents for the tangents job (#1914; canvas primitives: Asset job): `tangents_of` takes a mesh as triangle corners (positions, normals and the chosen uv set) and answers each corner's tangent as x, y, z and the bitangent's sign w. It is built by `node scripts/tangents-wasm.mjs` into `packages/jobs/engine/tangents/mikktspace.wasm`, which the tangents tool loads; the tool welds the corners back into vertices.

## Where new code goes

- `src/lib.rs`: the corner arrays and the WebAssembly calls. The algorithm is `mikktspace`'s, never here.

## What it may import

`mikktspace`, vendored in `vendor/mikktspace` on the workspace's glam.

## Deviations

None.
