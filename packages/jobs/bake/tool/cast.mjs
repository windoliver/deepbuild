import { createHash } from 'node:crypto';
import { Refused } from './canvas.mjs';

const ARRAYS = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' };
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NORMALIZED = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const n = Math.hypot(a[0], a[1], a[2]);
  return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : null;
};
const mix = (w, a, b, c) => [0, 1, 2].map((k) => w[0] * a[k] + w[1] * b[k] + w[2] * c[k]);

function accessor(json, bin, index) {
  const a = json.accessors?.[index];
  if (!a || !WIDTH[a.type] || !ARRAYS[a.componentType]) throw new Refused(`the source names accessor ${index}, which it doesn't hold`);
  const width = WIDTH[a.type];
  const out = new Float64Array(a.count * width);
  if (a.bufferView === undefined) return out;
  const view = json.bufferViews[a.bufferView];
  const size = BYTES[a.componentType];
  const stride = view.byteStride || size * width;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if ((view.buffer ?? 0) !== 0 || start + stride * (a.count - 1) + size * width > bin.length) throw new Refused(`the source's accessor ${index} reads past its binary chunk`);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const scale = a.normalized ? NORMALIZED[a.componentType] : 1;
  for (let i = 0; i < a.count; i += 1) for (let c = 0; c < width; c += 1) out[i * width + c] = dv[ARRAYS[a.componentType]](start + i * stride + c * size, true) / scale;
  return out;
}

function matrixOf(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [s, t] = [node.scale ?? [1, 1, 1], node.translation ?? [0, 0, 0]];
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
const times = (a, b) => Array.from({ length: 16 }, (_, n) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (n % 4)] * b[Math.floor(n / 4) * 4 + k], 0));

export function readSource(params, bytes) {
  const b = Buffer.from(bytes);
  const sha = createHash('sha256').update(b).digest('hex');
  if (params.source !== sha) throw new Refused(`source names ${params.source}, and the input source is ${sha}`);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(16) !== 0x4e4f534a) throw new Refused('the source is no binary glTF (.glb) file');
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const at = 20 + b.readUInt32LE(12);
  const bin = at + 8 <= b.length ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  const [positions, normals, faces, smooth] = [[], [], [], []];
  const visit = (i, parent) => {
    const node = json.nodes?.[i];
    if (!node) throw new Refused(`the source names node ${i}, which it doesn't hold`);
    const m = times(parent, matrixOf(node));
    const cof = cross([m[4], m[5], m[6]], [m[8], m[9], m[10]]).concat(cross([m[8], m[9], m[10]], [m[0], m[1], m[2]]), cross([m[0], m[1], m[2]], [m[4], m[5], m[6]]));
    const flip = dot([m[0], m[1], m[2]], cross([m[4], m[5], m[6]], [m[8], m[9], m[10]])) < 0;
    for (const p of json.meshes?.[node.mesh]?.primitives ?? []) {
      if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION === undefined) continue;
      const pos = accessor(json, bin, p.attributes.POSITION);
      const nor = p.attributes.NORMAL === undefined ? null : accessor(json, bin, p.attributes.NORMAL);
      const base = positions.length;
      for (let v = 0; v < pos.length / 3; v += 1) {
        const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
        positions.push([m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]);
        const n = nor ? [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]] : [0, 0, 0];
        normals.push(unit([0, 1, 2].map((r) => (flip ? -1 : 1) * (cof[r] * n[0] + cof[3 + r] * n[1] + cof[6 + r] * n[2]))) ?? [0, 0, 0]);
      }
      const idx = p.indices === undefined ? Array.from({ length: pos.length / 3 }, (_, k) => k) : accessor(json, bin, p.indices);
      for (let k = 0; k + 2 < idx.length; k += 3) {
        faces.push(flip ? [base + idx[k], base + idx[k + 2], base + idx[k + 1]] : [base + idx[k], base + idx[k + 1], base + idx[k + 2]]);
        smooth.push(nor !== null);
      }
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? (json.nodes ?? []).map((_, i) => i).filter((i) => !(json.nodes ?? []).some((n) => (n.children ?? []).includes(i)));
  for (const r of roots) visit(r, matrixOf({}));
  if (!faces.length) throw new Refused('the source holds no triangles');
  return { positions, normals, faces, smooth };
}

export function meanCurvature(positions, faces) {
  const weld = new Map();
  const reach = positions.reduce((m, p) => Math.max(m, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])), 0) * 1e-7 || 1;
  const id = positions.map((p) => {
    const key = p.map((x) => Math.round(x / reach)).join(' ');
    if (!weld.has(key)) weld.set(key, weld.size);
    return weld.get(key);
  });
  const lap = Array.from({ length: weld.size }, () => [0, 0, 0]);
  const normal = Array.from({ length: weld.size }, () => [0, 0, 0]);
  const area = new Float64Array(weld.size);
  for (const f of faces) {
    const p = f.map((v) => positions[v]);
    const n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    const twice = Math.hypot(...n);
    if (!(twice > 0)) continue;
    const cots = [0, 1, 2].map((c) => dot(sub(p[(c + 1) % 3], p[c]), sub(p[(c + 2) % 3], p[c])) / twice);
    const obtuse = cots.findIndex((x) => x < 0);
    for (let c = 0; c < 3; c += 1) {
      const [a, b, o] = [c, (c + 1) % 3, (c + 2) % 3];
      const [vb, vo] = [id[f[b]], id[f[o]]];
      for (let k = 0; k < 3; k += 1) {
        lap[vb][k] += cots[a] * (p[o][k] - p[b][k]);
        lap[vo][k] += cots[a] * (p[b][k] - p[o][k]);
      }
      const [ab, ao] = [sub(p[b], p[a]), sub(p[o], p[a])];
      area[id[f[a]]] += obtuse < 0 ? (dot(ab, ab) * cots[o] + dot(ao, ao) * cots[b]) / 8 : twice / (obtuse === a ? 4 : 8);
      for (let k = 0; k < 3; k += 1) normal[id[f[a]]][k] += n[k];
    }
  }
  const welded = lap.map((l, v) => {
    const n = unit(normal[v]);
    return n && area[v] > 0 ? -dot(l, n) / (4 * area[v]) : 0;
  });
  return id.map((v) => welded[v]);
}

function bvh(positions, faces) {
  const box = faces.map((f) => [0, 1, 2].map((k) => [Math.min(...f.map((v) => positions[v][k])), Math.max(...f.map((v) => positions[v][k]))]));
  const build = (list) => {
    const lo = [0, 1, 2].map((k) => list.reduce((m, t) => Math.min(m, box[t][k][0]), Infinity));
    const hi = [0, 1, 2].map((k) => list.reduce((m, t) => Math.max(m, box[t][k][1]), -Infinity));
    const node = { lo, hi, list: null, kids: null };
    if (list.length <= 4) node.list = list;
    else {
      const axis = [0, 1, 2].reduce((a, k) => (hi[k] - lo[k] > hi[a] - lo[a] ? k : a), 0);
      const sorted = [...list].sort((a, b) => box[a][axis][0] + box[a][axis][1] - box[b][axis][0] - box[b][axis][1]);
      node.kids = [build(sorted.slice(0, sorted.length >> 1)), build(sorted.slice(sorted.length >> 1))];
    }
    return node;
  };
  return build(faces.map((_, t) => t));
}

function slab(node, o, inv, far) {
  let [t0, t1] = [0, far];
  for (let k = 0; k < 3; k += 1) {
    if (!Number.isFinite(inv[k])) {
      if (o[k] < node.lo[k] || o[k] > node.hi[k]) return false;
      continue;
    }
    let [a, b] = [(node.lo[k] - o[k]) * inv[k], (node.hi[k] - o[k]) * inv[k]];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  return t0 <= t1 + 1e-12;
}

function first(mesh, root, o, d, far, facing) {
  const inv = d.map((v) => 1 / v);
  let best = null;
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!slab(node, o, inv, best ? best.t : far)) continue;
    if (node.kids) { stack.push(...node.kids); continue; }
    for (const t of node.list) {
      const p = mesh.faces[t].map((v) => mesh.positions[v]);
      const [e1, e2] = [sub(p[1], p[0]), sub(p[2], p[0])];
      if (facing && dot(cross(e1, e2), d) >= 0) continue;
      const q = cross(d, e2);
      const det = dot(e1, q);
      if (Math.abs(det) < 1e-18) continue;
      const s = sub(o, p[0]);
      const u = dot(s, q) / det;
      const r = cross(s, e1);
      const v = dot(d, r) / det;
      const at = dot(e2, r) / det;
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9 || at < -1e-12 || at > (best ? best.t : far)) continue;
      best = { t: at, face: t, w: [1 - u - v, u, v] };
    }
  }
  return best;
}

export function frame(low, face, w) {
  const f = low.faces[face];
  const p = f.map((v) => low.positions[v]);
  const flat = unit(cross(sub(p[1], p[0]), sub(p[2], p[0]))) ?? [0, 0, 1];
  const n = (low.normals && unit(mix(w, ...f.map((v) => low.normals[v])))) || flat;
  const uv = f.map((v) => low.uv1[v]);
  const [e1, e2] = [sub(p[1], p[0]), sub(p[2], p[0])];
  const [d1, d2] = [[uv[1][0] - uv[0][0], uv[1][1] - uv[0][1]], [uv[2][0] - uv[0][0], uv[2][1] - uv[0][1]]];
  const det = d1[0] * d2[1] - d2[0] * d1[1];
  const du = [0, 1, 2].map((k) => (e1[k] * d2[1] - e2[k] * d1[1]) / det);
  const dv = [0, 1, 2].map((k) => (e2[k] * d1[0] - e1[k] * d2[0]) / det);
  const t = unit(sub(du, n.map((x) => x * dot(du, n)))) ?? unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const b = cross(n, t);
  return { position: mix(w, ...p), n, t, b: dot(b, dv) > 0 ? b.map((x) => -x) : b };
}

export function cast(low, source, params, spots) {
  const root = bvh(source.positions, source.faces);
  const [hHigh, hLow] = [meanCurvature(source.positions, source.faces), meanCurvature(low.positions, low.faces)];
  const out = { normal: new Float64Array(spots.length * 3), curvature: new Float64Array(spots.length), hit: new Uint8Array(spots.length), missed: 0 };
  spots.forEach(([, face, w], s) => {
    const { position, n, t, b } = frame(low, face, w);
    const hit = first(source, root, position.map((x, k) => x + params.cage * n[k]), n.map((x) => -x), params.distance, true);
    if (!hit) { out.missed += 1; return; }
    const f = source.faces[hit.face];
    const p = f.map((v) => source.positions[v]);
    const found = (source.smooth[hit.face] && unit(mix(hit.w, ...f.map((v) => source.normals[v])))) || unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    out.normal.set([dot(found, t), dot(found, b), dot(found, n)], s * 3);
    out.curvature[s] = dot(hit.w, f.map((v) => hHigh[v])) - dot(w, low.faces[face].map((v) => hLow[v]));
    out.hit[s] = 1;
  });
  return out;
}

export function curvatureCodes(curvature, hit) {
  const sizes = [...curvature].filter((_, s) => hit[s]).map(Math.abs).sort((a, b) => a - b);
  const scale = sizes.length ? sizes[Math.floor(0.99 * (sizes.length - 1))] : 0;
  return Array.from(curvature, (h) => Math.round(Math.min(1, Math.max(0, scale > 0 ? 0.5 + (0.5 * h) / scale : 0.5)) * 255));
}
