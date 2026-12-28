import { createHash } from 'node:crypto';
import { readAccessor, readGlb, worldMatrices } from '../mesh/gltf.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function nodesOf(bytes) {
  const glb = readGlb(bytes);
  const out = [];
  for (const [node, m] of worldMatrices(glb.json)) {
    const n = glb.json.nodes[node];
    const mesh = glb.json.meshes?.[n.mesh];
    if (!mesh) continue;
    const points = [];
    const faces = [];
    for (const p of mesh.primitives) {
      const pos = readAccessor(glb, p.attributes.POSITION).values;
      const base = points.length;
      for (let i = 0; i < pos.length; i += 3) points.push([m[0] * pos[i] + m[4] * pos[i + 1] + m[8] * pos[i + 2] + m[12], m[1] * pos[i] + m[5] * pos[i + 1] + m[9] * pos[i + 2] + m[13], m[2] * pos[i] + m[6] * pos[i + 1] + m[10] * pos[i + 2] + m[14]]);
      const idx = p.indices === undefined ? points.slice(base).map((_, i) => i) : Array.from(readAccessor(glb, p.indices).values);
      for (let t = 0; t < idx.length; t += 3) faces.push([base + idx[t], base + idx[t + 1], base + idx[t + 2]]);
    }
    out.push({ name: n.name ?? mesh.name ?? `node ${node}`, points, faces });
  }
  return out;
}

function joined(nodes, weld) {
  const at = new Map();
  const points = [];
  const faces = [];
  const owner = [];
  for (const node of nodes) {
    const remap = node.points.map((p) => {
      const key = p.map((c) => Math.round(c / weld)).join(',');
      if (!at.has(key)) { at.set(key, points.length); points.push(p); }
      return at.get(key);
    });
    for (const f of node.faces) {
      const g = f.map((i) => remap[i]);
      if (g[0] === g[1] || g[1] === g[2] || g[0] === g[2]) continue;
      faces.push(g);
      owner.push(node.name);
    }
  }
  return { points, faces, owner };
}

function openEdges({ faces }) {
  const count = new Map();
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const key = `${f[k]}>${f[(k + 1) % 3]}`;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  let bad = 0;
  for (const [key, n] of count) {
    const [a, b] = key.split('>');
    if (n !== 1 || count.get(`${b}>${a}`) !== 1) bad++;
  }
  return bad;
}

function contains({ points, faces }, p) {
  const d = [0.4472135954999579, 0.7745966692414834, 0.4472135954999579];
  let n = 0;
  for (const [i, j, k] of faces) {
    const a = points[i];
    const e1 = sub(points[j], a);
    const e2 = sub(points[k], a);
    const h = cross(d, e2);
    const det = dot(e1, h);
    if (det === 0) continue;
    const s = sub(p, a);
    const u = dot(s, h) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(s, e1);
    const v = dot(d, q) / det;
    if (v < 0 || u + v > 1) continue;
    if (dot(e2, q) / det > 0) n++;
  }
  return n % 2 === 1;
}

function hullOf(points) {
  const n = points.length;
  const centre = points.reduce((c, p) => [c[0] + p[0] / n, c[1] + p[1] / n, c[2] + p[2] / n], [0, 0, 0]);
  const size = Math.max(...points.map((p) => Math.hypot(...sub(p, centre)))) || 1;
  const eps = 1e-10 * size;
  const plane = (a, b, c) => {
    const normal = cross(sub(points[b], points[a]), sub(points[c], points[a]));
    const l = Math.hypot(...normal);
    return l > 0 ? { v: [a, b, c], normal: normal.map((x) => x / l), offset: dot(normal, points[a]) / l } : null;
  };
  const start = [0];
  for (let i = 1; i < n && start.length < 2; i++) if (Math.hypot(...sub(points[i], points[0])) > 1e3 * eps) start.push(i);
  for (let i = 1; i < n && start.length < 3; i++) if (!start.includes(i) && Math.hypot(...cross(sub(points[start[1]], points[0]), sub(points[i], points[0]))) > 1e3 * eps * size) start.push(i);
  if (start.length < 3) return { points, normals: [], edges: [] };
  const base = plane(...start);
  let apex = -1;
  for (let i = 0; i < n; i++) if (Math.abs(dot(base.normal, points[i]) - base.offset) > 1e3 * eps && (apex < 0 || Math.abs(dot(base.normal, points[i]) - base.offset) > Math.abs(dot(base.normal, points[apex]) - base.offset))) apex = i;
  if (apex < 0) return { points, normals: [base.normal, base.normal.map((c) => -c)], edges: [] };
  const [a, b, c] = start;
  let faces = dot(base.normal, points[apex]) - base.offset > 0 ? [plane(a, c, b), plane(a, b, apex), plane(b, c, apex), plane(c, a, apex)] : [plane(a, b, c), plane(a, apex, b), plane(b, apex, c), plane(c, apex, a)];
  for (let i = 0; i < n; i++) {
    if ([a, b, c, apex].includes(i)) continue;
    const seen = faces.filter((f) => dot(f.normal, points[i]) - f.offset > eps);
    if (!seen.length) continue;
    const count = new Map();
    for (const f of seen) for (let k = 0; k < 3; k++) count.set(`${f.v[k]},${f.v[(k + 1) % 3]}`, true);
    const horizon = [];
    for (const f of seen) for (let k = 0; k < 3; k++) if (!count.has(`${f.v[(k + 1) % 3]},${f.v[k]}`)) horizon.push([f.v[k], f.v[(k + 1) % 3]]);
    faces = faces.filter((f) => !seen.includes(f));
    for (const [u, v] of horizon) { const f = plane(u, v, i); if (f) faces.push(f); }
  }
  const normals = [];
  for (const f of faces) if (!normals.some((m) => dot(m, f.normal) > 1 - 1e-12)) normals.push(f.normal);
  const by = new Map();
  for (const f of faces) for (let k = 0; k < 3; k++) by.set(`${f.v[k]},${f.v[(k + 1) % 3]}`, f);
  const edges = [];
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const [u, v] = [f.v[k], f.v[(k + 1) % 3]];
    const other = by.get(`${v},${u}`);
    if (u > v || !other || dot(other.normal, f.normal) > 1 - 1e-12) continue;
    const e = sub(points[v], points[u]);
    const l = Math.hypot(...e);
    if (l > 0 && !edges.some((x) => Math.abs(dot(x, e) / l) > 1 - 1e-12)) edges.push(e.map((x) => x / l));
  }
  return { points, normals, edges };
}

function overlapDepth(ha, hb, enough = -Infinity) {
  const axes = [...ha.normals, ...hb.normals];
  let depth = Infinity;
  const along = (n) => {
    let [amin, amax, bmin, bmax] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of ha.points) { const s = dot(n, p); if (s < amin) amin = s; if (s > amax) amax = s; }
    for (const p of hb.points) { const s = dot(n, p); if (s < bmin) bmin = s; if (s > bmax) bmax = s; }
    depth = Math.min(depth, amax - bmin, bmax - amin);
  };
  for (const n of axes) { along(n); if (depth <= enough) return depth; }
  for (const x of ha.edges) for (const y of hb.edges) {
    const c = cross(x, y);
    const l = Math.hypot(...c);
    if (l < 1e-6) continue;
    along(c.map((v) => v / l));
    if (depth <= enough) return depth;
  }
  return depth;
}

function seededPoints(seed, count, lo, hi) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: count }, () => [0, 1, 2].map((k) => lo[k] + next() * (hi[k] - lo[k])));
}

function distanceToSurface({ points, faces }, p) {
  let best = Infinity;
  for (const [i, j, k] of faces) {
    const a = points[i];
    const ab = sub(points[j], a);
    const ac = sub(points[k], a);
    const ap = sub(p, a);
    const d1 = dot(ab, ap);
    const d2 = dot(ac, ap);
    let q;
    if (d1 <= 0 && d2 <= 0) q = a;
    else {
      const bp = sub(p, points[j]);
      const d3 = dot(ab, bp);
      const d4 = dot(ac, bp);
      const cp = sub(p, points[k]);
      const d5 = dot(ab, cp);
      const d6 = dot(ac, cp);
      const vc = d1 * d4 - d3 * d2;
      const vb = d5 * d2 - d1 * d6;
      const va = d3 * d6 - d5 * d4;
      if (d3 >= 0 && d4 <= d3) q = points[j];
      else if (d6 >= 0 && d5 <= d6) q = points[k];
      else if (vc <= 0 && d1 >= 0 && d3 <= 0) q = a.map((x, m) => x + ab[m] * (d1 / (d1 - d3)));
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) q = a.map((x, m) => x + ac[m] * (d2 / (d2 - d6)));
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); q = points[j].map((x, m) => x + (points[k][m] - x) * w); }
      else { const den = 1 / (va + vb + vc); const v = vb * den; const w = vc * den; q = a.map((x, m) => x + ab[m] * v + ac[m] * w); }
    }
    best = Math.min(best, Math.hypot(...sub(p, q)));
  }
  return best;
}

export function booleanHolds(params, operands, output) {
  const found = [];
  const weldAt = params.weld ?? 0.00001;
  const ins = operands.map((bytes) => nodesOf(bytes));
  const outNodes = nodesOf(output);
  const solids = ins.map((nodes) => joined(nodes, weldAt));
  const result = joined(outNodes, weldAt);
  const open = openEdges(result);
  if (open) found.push(`the result isn't watertight: ${open} edges aren't shared by exactly two faces that agree on which side is out`);
  const names = new Set(ins.flatMap((nodes) => nodes.map((n) => n.name)));
  const strays = outNodes.map((n) => n.name).filter((n) => !names.has(n));
  if (params.parts !== 'merge' && strays.length) found.push(`the result's parts ${strays.join(', ')} come from no operand's part`);
  const lo = [0, 1, 2].map((k) => Math.min(...solids.flatMap((s) => s.points.map((p) => p[k]))));
  const hi = [0, 1, 2].map((k) => Math.max(...solids.flatMap((s) => s.points.map((p) => p[k]))));
  let tested = 0;
  let disagreed = 0;
  for (const p of seededPoints(4096, 4096, lo, hi)) {
    if (solids.some((s) => distanceToSurface(s, p) < 10 * weldAt)) continue;
    tested++;
    let want = contains(solids[0], p);
    let decided = -1;
    params.ops.forEach((o, i) => {
      const other = contains(solids[i + 1], p);
      const next = o.op === 'union' ? want || other : o.op === 'difference' ? want && !other : want && other;
      if (next !== want) decided = i;
      want = next;
    });
    if (contains(result, p) !== want) {
      disagreed++;
      const by = decided < 0 ? 'the base' : `ops[${decided}] (${params.ops[decided].op})`;
      if (disagreed === 1) found.push(`${by} disagrees at (${p.map((c) => c.toFixed(4)).join(', ')}): the result is ${want ? 'outside' : 'inside'} where the ops say ${want ? 'inside' : 'outside'}`);
    }
  }
  return { found, tested, disagreed };
}

export function fractureHolds(params, source, asset, sourceOut) {
  const limit = 0.001;
  const found = [];
  const made = JSON.parse(Buffer.from(asset).toString('utf8'));
  if (made.source !== createHash('sha256').update(source).digest('hex') || !Buffer.from(sourceOut).equals(Buffer.from(source))) found.push(`the fracture names its source ${made.source}, and its input mesh is another`);
  const hulls = made.pieces.map((p) => ({ piece: p.name, points: p.hull }));
  const bonds = made.bonds.map((b) => [b.a, b.b]);
  const most = params.hulls?.max_points ?? 64;
  const held = new Map();
  for (const h of hulls) {
    if (h.points.length > most) found.push(`${h.piece}'s hull has ${h.points.length} points, over max_points ${most}`);
    held.set(h.piece, hullOf(h.points));
  }
  for (const [a, b] of bonds) {
    if (!held.has(a) || !held.has(b)) { found.push(`the bond ${a}–${b} names a piece with no hull`); continue; }
    const depth = overlapDepth(held.get(a), held.get(b), limit);
    if (depth > limit) found.push(`the bonded hulls of ${a} and ${b} overlap by ${(depth * 1000).toFixed(2)} mm, over ${limit * 1000} mm`);
  }
  return found;
}
