import { createHash } from 'node:crypto';

const pad4 = (n) => (n + 3) & ~3;

export function glb(nodes) {
  const chunks = [];
  let offset = 0;
  const views = [];
  const accessors = [];
  const add = (array, target, type, componentType, count, minmax) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes, Buffer.alloc(pad4(bytes.length) - bytes.length));
    offset += pad4(bytes.length);
    accessors.push({ bufferView: views.length - 1, componentType, count, type, ...(minmax ?? {}) });
    return accessors.length - 1;
  };
  const meshes = nodes.map((n) => {
    const p = Float32Array.from(n.positions);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[i + k]); max[k] = Math.max(max[k], p[i + k]); }
    const attributes = { POSITION: add(p, 34962, 'VEC3', 5126, p.length / 3, { min, max }) };
    if (n.uv0) attributes.TEXCOORD_0 = add(Float32Array.from(n.uv0), 34962, 'VEC2', 5126, n.uv0.length / 2);
    const indices = add(Uint32Array.from(n.indices), 34963, 'SCALAR', 5125, n.indices.length);
    return { name: n.name, primitives: [{ attributes, indices, mode: 4 }] };
  });
  const json = {
    asset: { version: '2.0', generator: 'deepbuild acceptance 444' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes: nodes.map((n, i) => ({ name: n.name, mesh: i })),
    meshes,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: offset }],
  };
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  text = Buffer.concat([text, Buffer.alloc(pad4(text.length) - text.length, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  return Buffer.concat([head, ch(text.length, 0x4e4f534a), text, ch(bin.length, 0x004e4942), bin]);
}

const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const READERS = { 5120: ['getInt8', 1], 5121: ['getUint8', 1], 5122: ['getInt16', 2], 5123: ['getUint16', 2], 5125: ['getUint32', 4], 5126: ['getFloat32', 4] };

function accessor(json, bin, index) {
  const a = json.accessors[index];
  const v = json.bufferViews[a.bufferView];
  const [get, width] = READERS[a.componentType];
  const n = SIZES[a.type];
  const stride = v.byteStride ?? width * n;
  const base = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const dv = new DataView(bin.buffer);
  const out = new Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = dv[get](base + i * stride + k * width, true);
  return out;
}

function matrixOf(node) {
  if (node.matrix) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
const mul = (a, b) => Array.from({ length: 16 }, (_, i) => { const c = Math.floor(i / 4); const r = i % 4; let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; return s; });

export function readGlb(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) throw Error('not a glTF binary');
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8'));
  const at = 20 + jsonLen;
  const bin = at + 8 <= b.length ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  const parts = [];
  const visit = (index, parent) => {
    const node = json.nodes[index];
    const m = mul(parent, matrixOf(node));
    if (node.mesh !== undefined) {
      const positions = [];
      const indices = [];
      const uv0 = [];
      let hasUv = true;
      for (const prim of json.meshes[node.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4) throw Error(`node ${node.name ?? index} holds a primitive whose mode isn't triangles`);
        const base = positions.length / 3;
        const p = accessor(json, bin, prim.attributes.POSITION);
        for (let i = 0; i < p.length; i += 3) {
          const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
          positions.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        }
        if (prim.attributes.TEXCOORD_0 !== undefined) uv0.push(...accessor(json, bin, prim.attributes.TEXCOORD_0)); else hasUv = false;
        const idx = prim.indices !== undefined ? accessor(json, bin, prim.indices) : Array.from({ length: p.length / 3 }, (_, i) => i);
        for (const i of idx) indices.push(base + i);
      }
      parts.push({ name: node.name ?? `node ${index}`, positions, indices, ...(hasUv ? { uv0 } : {}) });
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? json.nodes.map((_, i) => i);
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of roots) visit(r, identity);
  return parts;
}

export function merge(parts) {
  const positions = [];
  const indices = [];
  for (const p of parts) {
    const base = positions.length / 3;
    positions.push(...p.positions);
    for (const i of p.indices) indices.push(base + i);
  }
  return { name: parts.map((p) => p.name).join('+'), positions, indices };
}

export function weld(mesh, tolerance = 1e-5) {
  const cell = tolerance * 2;
  const grid = new Map();
  const map = new Int32Array(mesh.positions.length / 3);
  const kept = [];
  for (let i = 0; i < map.length; i++) {
    const p = [mesh.positions[3 * i], mesh.positions[3 * i + 1], mesh.positions[3 * i + 2]];
    const c = p.map((v) => Math.floor(v / cell));
    let found = -1;
    for (let dx = -1; dx <= 1 && found < 0; dx++) for (let dy = -1; dy <= 1 && found < 0; dy++) for (let dz = -1; dz <= 1 && found < 0; dz++) {
      for (const j of grid.get(`${c[0] + dx},${c[1] + dy},${c[2] + dz}`) ?? []) {
        const q = kept[j];
        if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= tolerance) { found = j; break; }
      }
    }
    if (found < 0) {
      found = kept.length;
      kept.push(p);
      const key = c.join(',');
      grid.set(key, [...(grid.get(key) ?? []), found]);
    }
    map[i] = found;
  }
  const tris = [];
  for (let t = 0; t < mesh.indices.length; t += 3) tris.push([map[mesh.indices[t]], map[mesh.indices[t + 1]], map[mesh.indices[t + 2]]]);
  return { vertices: kept, tris };
}

export function watertightFailures(mesh, what, tolerance = 1e-5) {
  const { tris } = weld(mesh, tolerance);
  const directed = new Map();
  const failures = [];
  for (const [a, b, c] of tris) {
    if (a === b || b === c || a === c) { failures.push(`${what}: a face collapses to an edge after welding`); continue; }
    for (const [u, v] of [[a, b], [b, c], [c, a]]) directed.set(`${u}>${v}`, (directed.get(`${u}>${v}`) ?? 0) + 1);
  }
  let open = 0;
  let shared = 0;
  for (const [key, n] of directed) {
    const [u, v] = key.split('>');
    if (n > 1) shared++;
    if (!directed.has(`${v}>${u}`)) open++;
  }
  if (open) failures.push(`${what}: ${open} edges have one face, so it isn't closed`);
  if (shared) failures.push(`${what}: ${shared} edges are used by more than two faces or twice the same way`);
  if (!tris.length) failures.push(`${what}: it has no faces`);
  return failures;
}

export function volume(mesh) {
  const p = mesh.positions;
  let v = 0;
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = [mesh.indices[t] * 3, mesh.indices[t + 1] * 3, mesh.indices[t + 2] * 3];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

export function components(mesh, tolerance = 1e-5) {
  const { vertices, tris } = weld(mesh, tolerance);
  const parent = vertices.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (const [a, b, c] of tris) { parent[find(a)] = find(b); parent[find(b)] = find(c); }
  return new Set(tris.map(([a]) => find(a))).size;
}

export function bounds(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], positions[i + k]); max[k] = Math.max(max[k], positions[i + k]); }
  return { min, max, diagonal: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; };

function closest(p, a, b, c) {
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]; }
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]; }
  const denom = 1 / (va + vb + vc); const v = vb * denom; const w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

function triangles(mesh) {
  const p = mesh.positions;
  const out = [];
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => { const i = mesh.indices[t + k] * 3; return [p[i], p[i + 1], p[i + 2]]; });
    out.push(v);
  }
  return out;
}

class Surface {
  constructor(mesh, cell) {
    this.tris = triangles(mesh);
    this.cell = cell;
    this.grid = new Map();
    this.tris.forEach((t, i) => {
      const lo = [0, 1, 2].map((k) => Math.floor(Math.min(t[0][k], t[1][k], t[2][k]) / cell));
      const hi = [0, 1, 2].map((k) => Math.floor(Math.max(t[0][k], t[1][k], t[2][k]) / cell));
      for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
        const key = `${x},${y},${z}`;
        const list = this.grid.get(key);
        if (list) list.push(i); else this.grid.set(key, [i]);
      }
    });
  }
  distance(p) {
    const c = p.map((v) => Math.floor(v / this.cell));
    let best = Infinity;
    const seen = new Set();
    for (let r = 0; r < 4096; r++) {
      for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== r) continue;
        for (const i of this.grid.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) {
          if (seen.has(i)) continue;
          seen.add(i);
          const t = this.tris[i];
          const q = closest(p, t[0], t[1], t[2]);
          best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        }
      }
      if (best <= r * this.cell) return best;
    }
    return best;
  }
}

function samples(mesh, spacing) {
  const out = [];
  for (const [a, b, c] of triangles(mesh)) {
    const longest = Math.max(Math.hypot(...sub(b, a)), Math.hypot(...sub(c, b)), Math.hypot(...sub(a, c)));
    const n = Math.max(1, Math.min(48, Math.ceil(longest / spacing)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n; const v = j / n; const w = 1 - u - v;
      out.push([a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v]);
    }
    out.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
  }
  return out;
}

export function surface(mesh) {
  const s = new Surface(mesh, bounds(mesh.positions).diagonal / 64);
  return (p) => s.distance(p);
}

export function twoSidedError(output, source) {
  const diagonal = bounds(source.positions).diagonal;
  const spacing = diagonal / 128;
  const toSource = new Surface(source, spacing * 2);
  const toOutput = new Surface(output, spacing * 2);
  let largest = 0;
  for (const p of samples(output, spacing)) largest = Math.max(largest, toSource.distance(p));
  for (const p of samples(source, spacing)) largest = Math.max(largest, toOutput.distance(p));
  return largest / diagonal;
}

export function hull(points) {
  const normals = [];
  const edges = new Map();
  const n = points.length;
  const span = bounds(points.flat()).diagonal || 1;
  const eps = span * 1e-9;
  const seen = new Set();
  const keep = (e) => { const d = norm(e); const s = d[0] < 0 || (d[0] === 0 && (d[1] < 0 || (d[1] === 0 && d[2] < 0))) ? d.map((v) => -v) : d; const key = s.map((v) => v.toFixed(7)).join(','); if (!edges.has(key)) edges.set(key, s); };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let normal = cross(sub(points[j], points[i]), sub(points[k], points[i]));
    if (Math.hypot(...normal) <= eps * span) continue;
    normal = norm(normal);
    const d = dot(normal, points[i]);
    let above = 0; let below = 0;
    for (let m = 0; m < n && !(above && below); m++) { const s = dot(normal, points[m]) - d; if (s > eps) above++; else if (s < -eps) below++; }
    if (above && below) continue;
    keep(sub(points[j], points[i])); keep(sub(points[k], points[j])); keep(sub(points[i], points[k]));
    const out = below ? normal : normal.map((v) => -v);
    const key = out.map((v) => v.toFixed(9)).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    normals.push(out);
  }
  return { points, normals, edges: [...edges.values()] };
}

function overlapAlong(a, b, d) {
  let amin = Infinity; let amax = -Infinity; let bmin = Infinity; let bmax = -Infinity;
  for (const p of a) { const s = dot(p, d); amin = Math.min(amin, s); amax = Math.max(amax, s); }
  for (const p of b) { const s = dot(p, d); bmin = Math.min(bmin, s); bmax = Math.max(bmax, s); }
  return Math.min(amax - bmin, bmax - amin);
}

export function overlapDepth(ha, hb, above = 0) {
  let depth = Infinity;
  for (const d of [...ha.normals, ...hb.normals]) { depth = Math.min(depth, overlapAlong(ha.points, hb.points, d)); if (depth <= above) return Math.max(depth, 0); }
  for (const u of ha.edges) for (const v of hb.edges) {
    const d = cross(u, v);
    if (Math.hypot(...d) < 1e-9) continue;
    depth = Math.min(depth, overlapAlong(ha.points, hb.points, norm(d)));
    if (depth <= above) return Math.max(depth, 0);
  }
  return Math.max(depth, 0);
}

export function plantOverlap(fracture, depth = 0.003) {
  const bond = fracture.bonds[0];
  const byName = new Map(fracture.pieces.map((p) => [p.name, p]));
  const a = byName.get(bond.a);
  const h = hull(a.hull);
  const width = (d) => { let lo = Infinity; let hi = -Infinity; for (const p of a.hull) { const s = dot(p, d); lo = Math.min(lo, s); hi = Math.max(hi, s); } return hi - lo; };
  let best = { d: [1, 0, 0], w: width([1, 0, 0]) };
  const consider = (d) => { if (Math.hypot(...d) < 1e-9) return; const n = norm(d); const w = width(n); if (w < best.w) best = { d: n, w }; };
  for (const n of h.normals) consider(n);
  for (const u of h.edges) for (const v of h.edges) consider(cross(u, v));
  const t = best.d.map((v) => v * (best.w - depth));
  const pieces = fracture.pieces.map((p) => (p.name === bond.b ? { ...p, hull: a.hull.map(([x, y, z]) => [x + t[0], y + t[1], z + t[2]]) } : p));
  return { fracture: { ...fracture, pieces }, a: bond.a, b: bond.b };
}

export function earClip(profile) {
  const idx = profile.map((_, i) => i);
  const tris = [];
  const area = profile.reduce((s, p, i) => { const q = profile[(i + 1) % profile.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
  if (area < 0) idx.reverse();
  const inside = (p, a, b, c) => {
    const s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
    return s(a, b, p) >= 0 && s(b, c, p) >= 0 && s(c, a, p) >= 0;
  };
  while (idx.length > 3) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const [ia, ib, ic] = [idx[(i + idx.length - 1) % idx.length], idx[i], idx[(i + 1) % idx.length]];
      const [a, b, c] = [profile[ia], profile[ib], profile[ic]];
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 1e-12) continue;
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(profile[j], a, b, c))) continue;
      tris.push([ia, ib, ic]);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) throw Error('the profile is not a simple polygon');
  }
  tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

export function extrude(name, profile, z0, z1) {
  const n = profile.length;
  const positions = [];
  for (const [x, y] of profile) positions.push(x, y, z0);
  for (const [x, y] of profile) positions.push(x, y, z1);
  const indices = [];
  for (const [a, b, c] of earClip(profile)) { indices.push(n + a, n + b, n + c); indices.push(c, b, a); }
  const ccw = profile.reduce((s, p, i) => { const q = profile[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0;
  for (let i = 0; i < n; i++) {
    let [a, b] = [i, (i + 1) % n];
    if (!ccw) [a, b] = [b, a];
    indices.push(a, b, n + b, a, n + b, n + a);
  }
  return { name, positions, indices };
}

export function box(name, [x0, y0, z0], [x1, y1, z1]) {
  return extrude(name, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1);
}

export function crenellated(name, { length, height, merlon, crenel, merlonHeight, thickness }) {
  const top = [];
  for (let x = 0; x < length - 1e-9; x += merlon + crenel) {
    const end = Math.min(x + merlon, length);
    top.push([x, height + merlonHeight], [end, height + merlonHeight]);
    if (end < length - 1e-9) top.push([end, height], [Math.min(end + crenel, length), height]);
  }
  const profile = [[0, 0], [length, 0], ...top.reverse()];
  const clean = profile.filter((p, i) => { const q = profile[(i + 1) % profile.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9; });
  return extrude(name, clean, 0, thickness);
}

export function sphere(name, segments, rings, radius) {
  const positions = [0, radius(0, 0), 0];
  for (let r = 1; r < rings; r++) {
    const phi = (Math.PI * r) / rings;
    for (let s = 0; s < segments; s++) {
      const theta = (2 * Math.PI * s) / segments;
      const d = radius(phi, theta);
      positions.push(d * Math.sin(phi) * Math.cos(theta), d * Math.cos(phi), d * Math.sin(phi) * Math.sin(theta));
    }
  }
  positions.push(0, -radius(Math.PI, 0), 0);
  const south = positions.length / 3 - 1;
  const at = (r, s) => 1 + (r - 1) * segments + (s % segments);
  const indices = [];
  for (let s = 0; s < segments; s++) indices.push(0, at(1, s + 1), at(1, s));
  for (let r = 1; r < rings - 1; r++) for (let s = 0; s < segments; s++) indices.push(at(r, s), at(r, s + 1), at(r + 1, s + 1), at(r, s), at(r + 1, s + 1), at(r + 1, s));
  for (let s = 0; s < segments; s++) indices.push(south, at(rings - 1, s), at(rings - 1, s + 1));
  return { name, positions, indices };
}

export function bumpSphere() {
  return sphere('bump_sphere', 100, 101, (phi, theta) => 1 + 0.04 * Math.sin(5 * phi) * Math.cos(4 * theta));
}

export function chartedCube(name, size = 1) {
  const h = size / 2;
  const faces = [
    { n: [1, 0, 0], t: [0, 0, -1], b: [0, 1, 0] }, { n: [-1, 0, 0], t: [0, 0, 1], b: [0, 1, 0] },
    { n: [0, 1, 0], t: [1, 0, 0], b: [0, 0, -1] }, { n: [0, -1, 0], t: [1, 0, 0], b: [0, 0, 1] },
    { n: [0, 0, 1], t: [1, 0, 0], b: [0, 1, 0] }, { n: [0, 0, -1], t: [-1, 0, 0], b: [0, 1, 0] },
  ];
  const positions = []; const uv0 = []; const indices = [];
  faces.forEach((f, i) => {
    const cell = [(i % 3) / 3, Math.floor(i / 3) / 2];
    const base = positions.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(...[0, 1, 2].map((k) => f.n[k] * h + f.t[k] * u * h + f.b[k] * v * h));
      uv0.push(cell[0] + (0.02 + 0.29 * (u + 1) / 2), cell[1] + (0.02 + 0.46 * (v + 1) / 2));
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return { name, positions, indices, uv0 };
}

export function bowTie(name) {
  const a = box('a', [0, 0, 0], [0.4, 0.4, 0.4]);
  const b = box('b', [0.4, 0.4, 0], [0.8, 0.8, 0.4]);
  return { ...merge([a, b]), name };
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
