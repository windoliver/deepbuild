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

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.sqrt(dot(a, a));

export function placed(mesh, item) {
  const m = item.matrix;
  return mesh.positions.map(([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]);
}

export function faceNormals(faces, world) {
  return faces.map(([a, b, c]) => cross(sub(world[b], world[a]), sub(world[c], world[a])));
}

export function excludedFaces(normals) {
  const areas = normals.map((n) => length(n) / 2);
  const total = areas.reduce((s, a) => s + a, 0);
  return areas.map((a) => a <= total * 1e-12);
}

export function chartsOf(mesh, normals, excluded) {
  const parent = mesh.faces.map((_, i) => i);
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const unit = normals.map((n) => { const l = length(n); return l > 0 ? [n[0] / l, n[1] / l, n[2] / l] : n; });
  const byEdge = new Map();
  mesh.faces.forEach((f, i) => {
    if (excluded[i]) return;
    for (let k = 0; k < 3; k += 1) {
      const a = f[k], b = f[(k + 1) % 3];
      const edge = a < b ? `${a} ${b}` : `${b} ${a}`;
      byEdge.set(edge, [...(byEdge.get(edge) ?? []), i]);
    }
  });
  for (const list of byEdge.values()) {
    if (list.length !== 2) continue;
    const [i, j] = list;
    if (dot(unit[i], unit[j]) < 1 - 1e-9) continue;
    const [x, y] = [root(i), root(j)];
    parent[Math.max(x, y)] = Math.min(x, y);
  }
  const number = new Map();
  return mesh.faces.map((_, i) => {
    if (excluded[i]) return -1;
    const r = root(i);
    if (!number.has(r)) number.set(r, number.size);
    return number.get(r);
  });
}
