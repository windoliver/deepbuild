import { remesh } from './remesh.mjs';
import { serve } from './serve.mjs';
import { readGlb } from './gltf.mjs';
import { glbOf, namedParts } from './solid.mjs';

await serve('remesh', (params, inputs) => {
  const parts = namedParts(inputs.mesh, 'the mesh');
  const positions = [];
  const indices = [];
  const uv0 = [];
  for (const p of parts) {
    const base = positions.length / 3;
    for (const v of p.positions) positions.push(v);
    for (const i of p.indices) indices.push(base + i);
    if (p.uv0) for (const v of p.uv0) uv0.push(v);
  }
  const charted = parts.every((p) => p.uv0);
  const out = remesh(params, { positions: Float64Array.from(positions), indices: Uint32Array.from(indices), ...(charted && { uv0: Float64Array.from(uv0) }) });
  const primitive = { positions: out.positions, indices: out.indices, ...(out.uv0 && { uv0: out.uv0 }), ...(parts[0].material && { material: parts[0].material }) };
  return { mesh: glbOf([{ name: parts[0].name, primitives: [primitive] }], 'deep-remesh@1.1.0', readGlb(inputs.mesh)), report: Buffer.from(`${JSON.stringify(out.receipt)}\n`) };
});
