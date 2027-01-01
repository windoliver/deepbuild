import { createHash } from 'node:crypto';
import { readGlb, Refused, triangles } from './gltf.mjs';

const PAD_CELLS = 2;
const THINNEST = 8;
const NUDGE = [0.6180339887e-3, 0.4142135623e-3];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function bounds(lo, hi, n) {
  const extent = [0, 1, 2].map((k) => hi[k] - lo[k]);
  const most = Math.max(...extent);
  if (!(most > 0)) throw new Refused('the mesh has no extent to bound');
  const cell = extent.map((e) => Math.max(e, most / THINNEST) / (n - 2 * PAD_CELLS));
  const centre = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2);
  return { lo: centre.map((c, k) => c - (cell[k] * n) / 2), hi: centre.map((c, k) => c + (cell[k] * n) / 2), cell };
}

function closest(p, t) {
  const [a, b, c] = t;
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
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])];
  }
  const denom = 1 / (va + vb + vc); const v = vb * denom; const w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

function tree(tris) {
  const build = (items) => {
    const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
    for (const t of items) for (const q of t.p) for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; }
    if (items.length <= 4) return { lo, hi, items };
    const spans = [0, 1, 2].map((k) => hi[k] - lo[k]);
    const axis = spans[0] >= spans[1] && spans[0] >= spans[2] ? 0 : spans[1] >= spans[2] ? 1 : 2;
    const sorted = [...items].sort((x, y) => x.c[axis] - y.c[axis] || x.i - y.i);
    const half = sorted.length >> 1;
    return { lo, hi, left: build(sorted.slice(0, half)), right: build(sorted.slice(half)) };
  };
  return build(tris);
}

function boxGap(node, p) {
  let s = 0;
  for (let k = 0; k < 3; k++) {
    const d = p[k] < node.lo[k] ? node.lo[k] - p[k] : p[k] > node.hi[k] ? p[k] - node.hi[k] : 0;
    s += d * d;
  }
  return s;
}

function nearest(root, p) {
  let best = Infinity;
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (boxGap(node, p) >= best) continue;
    if (node.items) {
      for (const t of node.items) { const q = sub(p, closest(p, t.p)); const d = dot(q, q); if (d < best) best = d; }
      continue;
    }
    const [l, r] = [boxGap(node.left, p), boxGap(node.right, p)];
    if (l <= r) stack.push(node.right, node.left); else stack.push(node.left, node.right);
  }
  return Math.sqrt(best);
}

function crossings(tris, y, z) {
  const xs = [];
  for (const { p: [a, b, c] } of tris) {
    if (y < Math.min(a[1], b[1], c[1]) || y > Math.max(a[1], b[1], c[1]) || z < Math.min(a[2], b[2], c[2]) || z > Math.max(a[2], b[2], c[2])) continue;
    const det = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
    if (det === 0) continue;
    const u = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / det;
    const v = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / det;
    if (u < 0 || v < 0 || u + v > 1) continue;
    xs.push(a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]));
  }
  return xs.sort((p, q) => p - q);
}

export function sdf(params, meshBytes) {
  const n = params.resolution ?? 32;
  if (!Number.isInteger(n) || n < THINNEST || n > 64) throw new Refused(`the resolution is ${n}; it is ${THINNEST} to 64 cells a side`);
  const hash = createHash('sha256').update(meshBytes).digest('hex');
  if (params.mesh !== hash) throw new Refused(`the params name the mesh ${params.mesh}, and the mesh given hashes to ${hash}`);
  const { positions, indices } = triangles(readGlb(meshBytes));
  const tris = [];
  const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity];
  for (let t = 0; t < indices.length; t += 3) {
    const p = [0, 1, 2].map((k) => [positions[indices[t + k] * 3], positions[indices[t + k] * 3 + 1], positions[indices[t + k] * 3 + 2]]);
    for (const q of p) for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; }
    tris.push({ i: t / 3, p, c: [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3) });
  }
  const box = bounds(lo, hi, n);
  const root = tree(tris);
  const at = (k, i) => box.lo[k] + (i + 0.5) * box.cell[k];
  const field = Buffer.alloc(n * n * n * 4);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) {
    const xs = crossings(tris, at(1, y) + NUDGE[0] * box.cell[1], at(2, z) + NUDGE[1] * box.cell[2]);
    let passed = 0;
    for (let x = 0; x < n; x++) {
      const p = [at(0, x), at(1, y), at(2, z)];
      while (passed < xs.length && xs[passed] < p[0]) passed++;
      const d = nearest(root, p);
      field.writeFloatLE(passed % 2 === 1 ? -d : d, (x + n * (y + n * z)) * 4);
    }
  }
  const report = { mesh: hash, resolution: [n, n, n], lo: box.lo, hi: box.hi, triangles: tris.length };
  return { field, report: Buffer.from(JSON.stringify(report)) };
}
