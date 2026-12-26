import { createHash } from 'node:crypto';

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMPONENT = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function open(bytes, what) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) throw Error(`${what} is no binary glTF (.glb) file`);
  const length = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + length).toString('utf8'));
  const at = 20 + length;
  const bin = at + 8 <= b.length ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin, bytes: b };
}

export function unturned(glb, root) {
  const json = structuredClone(glb.json);
  for (const key of ['rotation', 'translation', 'scale', 'matrix']) delete json.nodes[root][key];
  const text = Buffer.from(JSON.stringify(json));
  const chunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat([glb.bin, Buffer.alloc((4 - (glb.bin.length % 4)) % 4)]);
  const head = (length, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
  const parts = [head(chunk.length, 0x4e4f534a), chunk, ...(bin.length ? [head(bin.length, 0x004e4942), bin] : [])];
  const file = Buffer.alloc(12);
  file.writeUInt32LE(0x46546c67, 0); file.writeUInt32LE(2, 4); file.writeUInt32LE(12 + parts.reduce((n, b) => n + b.length, 0), 8);
  return Buffer.concat([file, ...parts]);
}

function raw({ json, bin }, index) {
  const a = json.accessors[index];
  const [, bytes] = COMPONENT[a.componentType];
  const size = bytes * WIDTH[a.type];
  const view = json.bufferViews[a.bufferView];
  const stride = view.byteStride || size;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Buffer.concat(Array.from({ length: a.count }, (_, i) => bin.subarray(start + i * stride, start + i * stride + size)));
}

export function read(glb, index) {
  const a = glb.json.accessors[index];
  const [get, bytes, max] = COMPONENT[a.componentType];
  const width = WIDTH[a.type];
  const data = raw(glb, index);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const decode = a.normalized ? (x) => Math.max(x / max, -1) : (x) => x;
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, c) => decode(view[get]((i * width + c) * bytes, true))));
}

export const hashOf = (glb, index) => createHash('sha256').update(raw(glb, index)).digest('hex');

export function times(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

export function local(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const t = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0], t[1], t[2], 1,
  ];
}

export const point = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

export function worlds(json) {
  const nodes = json.nodes ?? [];
  const world = new Array(nodes.length).fill(null);
  const visit = (i, parent) => {
    world[i] = times(parent, local(nodes[i]));
    for (const c of nodes[i].children ?? []) visit(c, world[i]);
  };
  for (const r of json.scenes?.[json.scene ?? 0]?.nodes ?? []) visit(r, IDENTITY);
  return world;
}

export function subtree(json, root) {
  const out = [];
  const visit = (i) => { out.push(i); for (const c of json.nodes[i].children ?? []) visit(c); };
  visit(root);
  return out;
}

export function evaluate(glb, root) {
  const world = worlds(glb.json);
  const nodes = glb.json.nodes ?? [];
  const parts = [];
  for (const n of subtree(glb.json, root)) {
    const node = nodes[n];
    if (node.mesh === undefined) continue;
    const skin = node.skin === undefined ? null : glb.json.skins[node.skin];
    const ibm = skin?.inverseBindMatrices === undefined ? null : read(glb, skin.inverseBindMatrices);
    const joints = skin ? skin.joints.map((j, k) => times(world[j], ibm ? ibm[k] : IDENTITY)) : null;
    for (const p of glb.json.meshes[node.mesh].primitives) {
      const base = read(glb, p.attributes.POSITION);
      const js = p.attributes.JOINTS_0 === undefined ? null : read(glb, p.attributes.JOINTS_0);
      const ws = p.attributes.WEIGHTS_0 === undefined ? null : read(glb, p.attributes.WEIGHTS_0);
      const positions = base.map((v, i) => {
        if (!joints || !js) return point(world[n], v);
        const out = [0, 0, 0];
        const sum = ws[i].reduce((s, w) => s + w, 0) || 1;
        ws[i].forEach((w, k) => { if (w) point(joints[js[i][k]], v).forEach((x, c) => { out[c] += (x * w) / sum; }); });
        return out;
      });
      const order = p.indices === undefined ? base.map((_, i) => i) : read(glb, p.indices).map(([i]) => i);
      const owner = js ? js.map((j, i) => String(nodes[skin.joints[j[ws[i].reduce((b, w, k) => (w > ws[i][b] ? k : b), 0)]]]?.name ?? '')) : null;
      const influences = ws ? ws.reduce((m, w) => Math.max(m, w.filter((x) => x > 0).length), 0) : 0;
      parts.push({ node: n, name: node.name ?? `node ${n}`, positions, order, owner, influences, material: p.material, hash: hashOf(glb, p.attributes.POSITION), joints: skin?.joints.length ?? 0 });
    }
  }
  return parts;
}

export const faces = (parts) => parts.flatMap((p) => Array.from({ length: p.order.length / 3 }, (_, i) => [0, 1, 2].map((k) => p.positions[p.order[i * 3 + k]])));

function closest(p, a, b, c) {
  const sub = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const at = (u, v, w) => [a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w, a[2] * u + b[2] * v + c[2] * w];
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(1 - d1 / (d1 - d3), d1 / (d1 - d3), 0);
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(1 - d2 / (d2 - d6), 0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return at(0, 1 - w, w); }
  const s = 1 / (va + vb + vc);
  return at(1 - vb * s - vc * s, vb * s, vc * s);
}

const extent = (points, k) => points.reduce(([lo, hi], p) => [Math.min(lo, p[k]), Math.max(hi, p[k])], [Infinity, -Infinity]);
const SLICES = 64;

export const areaOf = ([a, b, c]) => Math.hypot(...[[1, 2], [2, 0], [0, 1]].map(([i, j]) => (b[i] - a[i]) * (c[j] - a[j]) - (b[j] - a[j]) * (c[i] - a[i]))) / 2;

export function surface(all) {
  const tris = all.filter(areaOf);
  const [lo, hi] = extent(tris.flat(), 2);
  const thick = (hi - lo) / SLICES || 1;
  const at = (z) => Math.min(SLICES - 1, Math.max(0, Math.floor((z - lo) / thick)));
  const slices = Array.from({ length: SLICES }, () => []);
  for (const t of tris) {
    const box = [0, 1, 2].map((k) => extent(t, k));
    for (let i = at(box[2][0]); i <= at(box[2][1]); i += 1) slices[i].push({ t, box });
  }
  return (p) => {
    let best = Infinity;
    const home = at(p[2]);
    for (let r = 0; r < SLICES && (r - 1) * thick < best; r += 1) {
      for (const i of r ? [home - r, home + r] : [home]) for (const { t, box } of slices[i] ?? []) {
        if (box.some(([low, high], k) => low - p[k] >= best || p[k] - high >= best)) continue;
        const q = closest(p, ...t);
        best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      }
    }
    return best;
  };
}

export function samplesOf(tris, count) {
  const areas = tris.map(areaOf);
  const total = areas.reduce((s, x) => s + x, 0);
  let [t, walked] = [0, areas[0] ?? 0];
  return Array.from({ length: tris.length ? count : 0 }, (_, k) => {
    while (walked < ((k + 0.5) / count) * total && t < tris.length - 1) walked += areas[++t];
    let [r1, r2] = [(k * 0.6180339887) % 1, (k * 0.7548776662) % 1];
    if (r1 + r2 > 1) [r1, r2] = [1 - r1, 1 - r2];
    const [a, b, c] = tris[t];
    return [0, 1, 2].map((i) => a[i] + r1 * (b[i] - a[i]) + r2 * (c[i] - a[i]));
  });
}
