import { flatten, itemsOf, primitivesOf, readGlb, Refused } from './glb.mjs';

export { Refused };

export function readMesh(bytes) {
  const glb = readGlb(bytes);
  const items = itemsOf(glb.json);
  if (!items.length) throw new Refused('no node of the .glb file places a mesh');
  const meshes = [...new Set(items.map((i) => i.mesh))];
  if (meshes.length > 1) throw new Refused(`unwrap reads one mesh, and the .glb file's nodes place the meshes ${meshes.join(' and ')}`);
  if (new Set(items.map((i) => i.id)).size !== items.length) throw new Refused('each node placing the mesh has its own name');
  for (const i of items) if (determinant(i.matrix) === 0) throw new Refused(`the item ${i.id}'s matrix flattens the mesh`);
  const primitives = primitivesOf(glb, meshes[0]);
  const mesh = flatten(primitives);
  if (!mesh.faces.length) throw new Refused('the mesh holds no triangles');
  if (!mesh.positions.every((p) => p.every(Number.isFinite))) throw new Refused('the mesh holds a position that isn\'t finite');
  return { ...mesh, glb, items, primitives, primitiveOfFace: mesh.faces.map(([a]) => mesh.primitive[a]) };
}

function determinant(m) {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}

export function placed(mesh, item) {
  const m = item.matrix;
  return mesh.positions.map(([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]);
}

export function faceAreas(faces, world) {
  return faces.map(([a, b, c]) => {
    const [p, q, r] = [world[a], world[b], world[c]];
    const [u, v] = [[q[0] - p[0], q[1] - p[1], q[2] - p[2]], [r[0] - p[0], r[1] - p[1], r[2] - p[2]]];
    return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  });
}

export function zeroArea(areas) {
  const total = areas.reduce((s, a) => s + a, 0);
  return areas.map((a) => a <= total * 1e-12);
}
