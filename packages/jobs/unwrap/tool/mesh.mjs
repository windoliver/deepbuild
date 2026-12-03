export class Refused extends Error {}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const ATTRIBUTES = { normals: 3, uv0: 2, joints: 4, weights: 4 };
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const tuple = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);

export function readMesh(bytes) {
  let mesh;
  try { mesh = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch (e) { throw new Refused(`the mesh isn't JSON: ${e.message}`); }
  if (!mesh || typeof mesh !== 'object' || Array.isArray(mesh)) throw new Refused('the mesh is a JSON object of positions and faces');
  const { positions, faces } = mesh;
  if (!Array.isArray(positions) || !positions.length || !positions.every((p) => tuple(p, 3))) throw new Refused('the mesh\'s positions are [x, y, z] in metres, at least one');
  const n = positions.length;
  if (!Array.isArray(faces) || !faces.length || !faces.every((f) => Array.isArray(f) && f.length === 3 && f.every((i) => Number.isSafeInteger(i) && i >= 0 && i < n))) throw new Refused(`the mesh's faces are [a, b, c], each a vertex index below ${n}, at least one`);
  for (const [name, size] of Object.entries(ATTRIBUTES)) {
    if (mesh[name] !== undefined && !(Array.isArray(mesh[name]) && mesh[name].length === n && mesh[name].every((v) => tuple(v, size)))) throw new Refused(`the mesh's ${name} are one [${size} numbers] per vertex`);
  }
  if (mesh.materials !== undefined && !(Array.isArray(mesh.materials) && mesh.materials.length === faces.length && mesh.materials.every(Number.isSafeInteger))) throw new Refused('the mesh\'s materials are one integer per face');
  const items = mesh.items ?? [{ id: 'mesh', matrix: IDENTITY }];
  if (!Array.isArray(items) || !items.length || !items.every((i) => i && typeof i.id === 'string' && i.id && tuple(i.matrix, 16))) throw new Refused('the mesh\'s items are [{id, matrix}], each matrix 16 numbers, column-major');
  if (new Set(items.map((i) => i.id)).size !== items.length) throw new Refused('each item of the mesh has its own id');
  for (const i of items) if (determinant(i.matrix) === 0) throw new Refused(`the item ${i.id}'s matrix flattens the mesh`);
  return { ...mesh, items };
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

export function chartsOf(mesh, normals, excluded, byMaterial) {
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
    if (byMaterial && mesh.materials && mesh.materials[i] !== mesh.materials[j]) continue;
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
