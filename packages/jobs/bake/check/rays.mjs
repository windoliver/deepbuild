import { createHash } from 'node:crypto';

const v3 = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b, s = 1) => [a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2]],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : null; },
  blend: (w, vs) => [0, 1, 2].map((k) => w[0] * vs[0][k] + w[1] * vs[1][k] + w[2] * vs[2][k]),
};

function values(gltf, bin, n) {
  const a = gltf.accessors[n];
  const view = gltf.bufferViews[a.bufferView];
  const width = { SCALAR: 1, VEC3: 3 }[a.type];
  const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
  if (!width || !size) throw Error(`the source's accessor ${n} isn't a SCALAR index or a VEC3 float`);
  const stride = view.byteStride || width * size;
  const base = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const dv = new DataView(bin.buffer);
  const one = { 5121: (o) => dv.getUint8(o), 5123: (o) => dv.getUint16(o, true), 5125: (o) => dv.getUint32(o, true), 5126: (o) => dv.getFloat32(o, true) }[a.componentType];
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, c) => one(base + i * stride + c * size)));
}

function local(node) {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const s = node.scale ?? [1, 1, 1];
  const t = node.translation ?? [0, 0, 0];
  const r = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]];
  return [0, 1, 2, 3].flatMap((c) => (c < 3 ? [r[0][c] * s[c], r[1][c] * s[c], r[2][c] * s[c], 0] : [...t, 1]));
}

export function readGlb(params, bytes) {
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== params.source) throw Error(`the input source hashes to ${sha}, and params.source names ${params.source}`);
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, jsonEnd).toString('utf8'));
  const bin = bytes.subarray(jsonEnd + 8, jsonEnd + 8 + bytes.readUInt32LE(jsonEnd));
  const mesh = { positions: [], normals: [], faces: [], smooth: [] };
  const walk = (n, parent) => {
    const m = local(gltf.nodes[n]);
    const w = Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + parent[k * 4 + (i % 4)] * m[(i >> 2) * 4 + k], 0));
    const cols = [0, 1, 2].map((c) => w.slice(c * 4, c * 4 + 3));
    const det = v3.dot(cols[0], v3.cross(cols[1], cols[2]));
    const inv = [v3.cross(cols[1], cols[2]), v3.cross(cols[2], cols[0]), v3.cross(cols[0], cols[1])].map((c) => c.map((x) => x / det));
    for (const prim of gltf.meshes?.[gltf.nodes[n].mesh]?.primitives ?? []) {
      if ((prim.mode ?? 4) !== 4) continue;
      const first = mesh.positions.length;
      const ps = values(gltf, bin, prim.attributes.POSITION);
      const ns = prim.attributes.NORMAL === undefined ? null : values(gltf, bin, prim.attributes.NORMAL);
      ps.forEach((p, i) => {
        mesh.positions.push([0, 1, 2].map((r) => w[r] * p[0] + w[4 + r] * p[1] + w[8 + r] * p[2] + w[12 + r]));
        mesh.normals.push(ns ? v3.norm([0, 1, 2].map((r) => inv[0][r] * ns[i][0] + inv[1][r] * ns[i][1] + inv[2][r] * ns[i][2])) : null);
      });
      const idx = prim.indices === undefined ? ps.map((_, i) => [i]) : values(gltf, bin, prim.indices);
      for (let i = 0; i + 2 < idx.length; i += 3) {
        const tri = [idx[i][0], idx[i + 1][0], idx[i + 2][0]].map((k) => first + k);
        mesh.faces.push(det < 0 ? [tri[0], tri[2], tri[1]] : tri);
        mesh.smooth.push(ns !== null);
      }
    }
    for (const c of gltf.nodes[n].children ?? []) walk(c, w);
  };
  const all = gltf.nodes.map((_, i) => i);
  const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? all.filter((i) => !gltf.nodes.some((x) => x.children?.includes(i)));
  roots.forEach((r) => walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  return mesh;
}

export function curvature(positions, faces) {
  const extent = positions.reduce((m, p) => Math.max(m, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])), 0) * 1e-7 || 1;
  const keys = new Map();
  const at = positions.map((p) => {
    const key = p.map((x) => Math.round(x / extent)).join(',');
    return keys.get(key) ?? keys.set(key, keys.size).get(key);
  });
  const edges = Array.from({ length: keys.size }, () => [0, 0, 0]);
  const normals = Array.from({ length: keys.size }, () => [0, 0, 0]);
  const areas = new Float64Array(keys.size);
  for (const f of faces) {
    const [a, b, c] = f.map((v) => positions[v]);
    const n = v3.cross(v3.sub(b, a), v3.sub(c, a));
    const area2 = Math.hypot(...n);
    if (area2 === 0) continue;
    const corners = [[a, b, c, f[0], f[1], f[2]], [b, c, a, f[1], f[2], f[0]], [c, a, b, f[2], f[0], f[1]]];
    const cot = corners.map(([o, p, q]) => v3.dot(v3.sub(p, o), v3.sub(q, o)) / area2);
    const wide = cot.some((x) => x < 0);
    corners.forEach(([o, p, q, vo, vp, vq], i) => {
      edges[at[vp]] = v3.add(edges[at[vp]], v3.sub(q, p), cot[i]);
      edges[at[vq]] = v3.add(edges[at[vq]], v3.sub(p, q), cot[i]);
      normals[at[vo]] = v3.add(normals[at[vo]], n);
      const [op, oq] = [v3.sub(p, o), v3.sub(q, o)];
      areas[at[vo]] += !wide ? (v3.dot(op, op) * cot[(i + 2) % 3] + v3.dot(oq, oq) * cot[(i + 1) % 3]) / 8 : area2 / (cot[i] < 0 ? 4 : 8);
    });
  }
  return at.map((k) => {
    const n = v3.norm(normals[k]);
    return n && areas[k] > 0 ? -v3.dot(edges[k], n) / (4 * areas[k]) : 0;
  });
}

function grid(mesh, cell) {
  const cells = new Map();
  const key = (i, j, k) => `${i},${j},${k}`;
  mesh.faces.forEach((f, t) => {
    const p = f.map((v) => mesh.positions[v]);
    const lo = [0, 1, 2].map((k) => Math.floor(Math.min(p[0][k], p[1][k], p[2][k]) / cell));
    const hi = [0, 1, 2].map((k) => Math.floor(Math.max(p[0][k], p[1][k], p[2][k]) / cell));
    for (let i = lo[0]; i <= hi[0]; i += 1) for (let j = lo[1]; j <= hi[1]; j += 1) for (let k = lo[2]; k <= hi[2]; k += 1) {
      const c = key(i, j, k);
      if (!cells.has(c)) cells.set(c, []);
      cells.get(c).push(t);
    }
  });
  const stamp = new Int32Array(mesh.faces.length).fill(-1);
  let ray = 0;
  return (origin, dir, far, facing) => {
    ray += 1;
    const end = v3.add(origin, dir, far);
    const lo = [0, 1, 2].map((k) => Math.floor((Math.min(origin[k], end[k]) - 1e-9) / cell));
    const hi = [0, 1, 2].map((k) => Math.floor((Math.max(origin[k], end[k]) + 1e-9) / cell));
    let best = null;
    for (let i = lo[0]; i <= hi[0]; i += 1) for (let j = lo[1]; j <= hi[1]; j += 1) for (let k = lo[2]; k <= hi[2]; k += 1) {
      for (const t of cells.get(key(i, j, k)) ?? []) {
        if (stamp[t] === ray) continue;
        stamp[t] = ray;
        const [a, b, c] = mesh.faces[t].map((v) => mesh.positions[v]);
        const n = v3.cross(v3.sub(b, a), v3.sub(c, a));
        const along = v3.dot(n, dir);
        if (along === 0 || (facing && along > 0)) continue;
        const d = v3.dot(n, v3.sub(a, origin)) / along;
        if (d < -1e-12 || d > far || (best && d >= best.d)) continue;
        const x = v3.add(origin, dir, d);
        const nn = v3.dot(n, n);
        const w = [v3.dot(v3.cross(v3.sub(c, b), v3.sub(x, b)), n) / nn, v3.dot(v3.cross(v3.sub(a, c), v3.sub(x, c)), n) / nn];
        w.push(1 - w[0] - w[1]);
        if (w.every((q) => q >= -1e-9)) best = { d, t, w };
      }
    }
    return best;
  };
}

export function recast(mesh, source, params, spots, frameAt) {
  const size = mesh.positions.reduce((m, p) => Math.max(m, ...p.map(Math.abs)), 0) * 2;
  const trace = grid(source, Math.max(params.distance, size / 64));
  const [hs, hl] = [curvature(source.positions, source.faces), curvature(mesh.positions, mesh.faces)];
  return spots.map(({ face, w }) => {
    const { at, n, t, b } = frameAt(face, w);
    const hit = trace(v3.add(at, n, params.cage), n.map((x) => -x), params.distance, true);
    if (!hit) {
      const gap = trace(at, n, params.distance, false);
      return { hit: false, gap: gap ? gap.d : null };
    }
    const f = source.faces[hit.t];
    const p = f.map((v) => source.positions[v]);
    const m = (source.smooth[hit.t] && v3.norm(v3.blend(hit.w, f.map((v) => source.normals[v])))) || v3.norm(v3.cross(v3.sub(p[1], p[0]), v3.sub(p[2], p[0])));
    const dh = v3.dot(hit.w, f.map((v) => hs[v])) - v3.dot(w, mesh.faces[face].map((v) => hl[v]));
    return { hit: true, normal: [v3.dot(m, t), v3.dot(m, b), v3.dot(m, n)], dh };
  });
}
