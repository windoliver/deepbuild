import { createHash } from 'node:crypto';
import { Refused } from './gltf.mjs';
import { compact, glbOf, manifoldLibrary, namedParts, toManifold, weld } from './solid.mjs';

const OPS = { union: 'add', difference: 'subtract', intersect: 'intersect' };

export async function boolean(params, base, withs) {
  if (params.solver === 'exact') throw new Refused('the exact solver runs through the private runner, and this tool is the manifold solver; ask for solver manifold or run the job on the runner\'s tool');
  if (params.ops.length !== withs.length) throw new Refused(`the boolean has ${params.ops.length} ops and ${withs.length} operand meshes; give one mesh for each op, in order`);
  const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
  const operands = [{ role: 'base', named: params.base, bytes: base }, ...withs.map((bytes, i) => ({ role: `ops[${i}].with`, named: params.ops[i].with, bytes }))];
  for (const o of operands) if (sha(o.bytes) !== o.named) throw new Refused(`the params' ${o.role} names ${o.named}, and that input is ${sha(o.bytes)}`);
  const wasm = await manifoldLibrary();
  const names = [];
  const materials = [];
  const solids = operands.map(({ role, named, bytes }) => {
    const what = `the input ${named} (${role})`;
    const parts = namedParts(bytes, what);
    const first = names.length;
    for (const p of parts) { names.push(p.name); materials.push(p.material); }
    return toManifold(wasm, weld(parts, params.weld), what, first);
  });
  let result = solids[0];
  params.ops.forEach((o, i) => { result = result[OPS[o.op]](solids[i + 1]); });
  if (result.status() !== 'NoError') throw new Refused(`the boolean's result isn't a closed manifold (${result.status()})`);
  const mesh = result.getMesh();
  const positions = Float64Array.from(mesh.vertProperties.filter((_, i) => i % mesh.numProp < 3));
  const faceIDs = mesh.faceID;
  const used = [...new Set(faceIDs)].sort((a, b) => a - b);
  const keep = params.parts === 'merge'
    ? [{ name: names[0], material: materials[0], faces: () => true }]
    : used.map((id) => ({ name: names[id], material: materials[id], faces: (t) => faceIDs[t] === id }));
  const nodes = keep.map((k) => ({ name: k.name, primitives: [{ ...compact(positions, mesh.triVerts, k.faces), material: k.material }] }));
  const receipt = {
    ops: params.ops.map((o) => o.op), solver: params.solver, triangles: mesh.numTri,
    parts: keep.map((k) => ({ name: k.name, triangles: mesh.triVerts.length / 3 === 0 ? 0 : Array.from({ length: mesh.numTri }, (_, t) => t).filter(k.faces).length })),
    volume: result.volume(), genus: result.genus(),
  };
  return { mesh: glbOf(nodes, 'manifold-boolean@3.5.5'), receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}
