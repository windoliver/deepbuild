import { createHash } from 'node:crypto';
import { rotate } from './world.mjs';

const EPS = 1e-6;
const inverse = ([x, y, z, w]) => [-x, -y, -z, w];

function slabs(p, d, half) {
  let [t0, t1, exit, sign] = [-Infinity, Infinity, -1, 1];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-12) {
      if (Math.abs(p[a]) > half[a]) return null;
      continue;
    }
    let [lo, hi] = [(-half[a] - p[a]) / d[a], (half[a] - p[a]) / d[a]];
    if (lo > hi) [lo, hi] = [hi, lo];
    if (lo > t0) t0 = lo;
    if (hi < t1) [t1, exit, sign] = [hi, a, Math.sign(d[a])];
  }
  if (t0 > t1) return null;
  const n = [0, 0, 0];
  n[exit] = sign;
  return [t0, t1, n];
}

function ball(p, d, centre, r) {
  const q = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]];
  const b = q[0] * d[0] + q[1] * d[1] + q[2] * d[2];
  const disc = b * b - (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - r * r);
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  return [-b - s, -b + s];
}

function tube(p, d, r, hh) {
  const a = d[0] * d[0] + d[2] * d[2];
  const c = p[0] * p[0] + p[2] * p[2] - r * r;
  let range;
  if (a < 1e-12) {
    if (c > 0) return null;
    range = [-Infinity, Infinity];
  } else {
    const b = p[0] * d[0] + p[2] * d[2];
    const disc = b * b - a * c;
    if (disc < 0) return null;
    const s = Math.sqrt(disc);
    range = [(-b - s) / a, (-b + s) / a];
  }
  if (Math.abs(d[1]) < 1e-12) return Math.abs(p[1]) > hh ? null : range;
  let [lo, hi] = [(-hh - p[1]) / d[1], (hh - p[1]) / d[1]];
  if (lo > hi) [lo, hi] = [hi, lo];
  const t0 = Math.max(range[0], lo);
  const t1 = Math.min(range[1], hi);
  return t0 > t1 ? null : [t0, t1];
}

function through(solid, x, z) {
  const back = inverse(solid.q);
  const p = rotate(back, [x - solid.pos[0], -solid.pos[1], z - solid.pos[2]]);
  const d = rotate(back, [0, 1, 0]);
  const at = (t) => [p[0] + t * d[0], p[1] + t * d[1], p[2] + t * d[2]];
  const unit = (v) => { const n = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return v.map((c) => c / n); };
  if (solid.kind === 'box') {
    const hit = slabs(p, d, solid.sizes);
    return hit && [hit[0], hit[1], rotate(solid.q, hit[2])[1]];
  }
  if (solid.kind === 'sphere') {
    const hit = ball(p, d, [0, 0, 0], solid.sizes[0]);
    return hit && [hit[0], hit[1], rotate(solid.q, unit(at(hit[1])))[1]];
  }
  const [hh, r] = solid.sizes;
  if (solid.kind === 'cylinder') {
    const hit = tube(p, d, r, hh);
    if (!hit) return null;
    const q = at(hit[1]);
    const cap = Math.abs(Math.abs(q[1]) - hh) <= 1e-9 && Math.sqrt(q[0] * q[0] + q[2] * q[2]) < r - 1e-9;
    return [hit[0], hit[1], rotate(solid.q, cap ? [0, Math.sign(q[1]), 0] : unit([q[0], 0, q[2]]))[1]];
  }
  const parts = [tube(p, d, r, hh), ball(p, d, [0, hh, 0], r), ball(p, d, [0, -hh, 0], r)].filter(Boolean);
  if (!parts.length) return null;
  const t0 = Math.min(...parts.map((h) => h[0]));
  const t1 = Math.max(...parts.map((h) => h[1]));
  const q = at(t1);
  const along = Math.max(-hh, Math.min(hh, q[1]));
  return [t0, t1, rotate(solid.q, unit([q[0], q[1] - along, q[2]]))[1]];
}

export function crossings(tris, x, z) {
  const hits = [];
  for (const [a, b, c] of tris) {
    const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    if (d === 0) continue;
    const wa = ((b[0] - x) * (c[2] - z) - (c[0] - x) * (b[2] - z)) / d;
    const wb = ((c[0] - x) * (a[2] - z) - (a[0] - x) * (c[2] - z)) / d;
    const wc = ((a[0] - x) * (b[2] - z) - (b[0] - x) * (a[2] - z)) / d;
    if (wa < 0 || wb < 0 || wc < 0) continue;
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const ny = n[1] / Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]);
    hits.push([wa * a[1] + wb * b[1] + wc * c[1] + 0, ny]);
  }
  hits.sort((p, q) => (p[0] - q[0]) || (p[1] - q[1]));
  const kept = [];
  for (const h of hits) {
    const last = kept[kept.length - 1];
    if (last && Math.abs(h[0] - last[0]) <= 1e-9 && (h[1] > 0) === (last[1] > 0)) continue;
    kept.push(h);
  }
  const out = [];
  let open = null;
  for (const [y, ny] of kept) {
    if (ny < 0) {
      open ??= [y, ny];
      continue;
    }
    out.push(open ? [open[0], y, ny] : [y, y, ny]);
    open = null;
  }
  if (open) out.push([open[0], open[0], open[1]]);
  return out;
}

function reachOf(solid) {
  if (solid.kind === 'triangles') return [solid.sizes[0], solid.sizes[2]];
  if (solid.kind === 'box') {
    const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => rotate(solid.q, e));
    return [0, 2].map((k) => axes.reduce((s, e, a) => s + Math.abs(e[k]) * solid.sizes[a], 0));
  }
  const r = solid.kind === 'sphere' ? solid.sizes[0] : solid.sizes[0] + solid.sizes[1];
  return [r, r];
}

export function voxelize(solids, cell, plant) {
  const h = cell / 2;
  const reach = solids.map(reachOf);
  let [i0, i1, k0, k1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let s = 0; s < solids.length; s++) {
    const [rx, rz] = reach[s];
    const { pos } = solids[s];
    i0 = Math.min(i0, Math.floor((pos[0] - rx) / cell));
    i1 = Math.max(i1, Math.floor((pos[0] + rx) / cell));
    k0 = Math.min(k0, Math.floor((pos[2] - rz) / cell));
    k1 = Math.max(k1, Math.floor((pos[2] + rz) / cell));
  }
  const width = i1 - i0 + 1;
  const depth = k1 - k0 + 1;
  const columns = Array.from({ length: width * depth }, () => []);
  for (let s = 0; s < solids.length; s++) {
    const [rx, rz] = reach[s];
    const { pos } = solids[s];
    const [a0, a1] = [Math.floor((pos[0] - rx) / cell), Math.floor((pos[0] + rx) / cell)];
    const [b0, b1] = [Math.floor((pos[2] - rz) / cell), Math.floor((pos[2] + rz) / cell)];
    for (let k = b0; k <= b1; k++) {
      for (let i = a0; i <= a1; i++) {
        const [x, z] = [(i + 0.5) * cell, (k + 0.5) * cell];
        const tri = solids[s].kind === 'triangles';
        const found = tri ? crossings(solids[s].tris, x, z) : [through(solids[s], x, z)].filter(Boolean);
        for (const hit of found) {
          const span = plant === 'raster_list_order_strict'
            ? [Math.floor(hit[0] / h), Math.floor(hit[1] / h), hit[2]]
            : [Math.floor(hit[0] / h + EPS), Math.ceil(hit[1] / h - EPS), hit[2]];
          if (tri) span[0] = Math.min(span[0], span[1] - 1);
          columns[(k - k0) * width + (i - i0)].push(span);
        }
      }
    }
  }
  return { i0, k0, width, depth, h, columns: columns.map(plant === 'raster_list_order_strict' ? painted : merged) };
}

export function within(grid, cell, bounds) {
  if (!bounds) return grid;
  const i0 = Math.max(grid.i0, Math.floor(bounds.min[0] / cell + EPS));
  const i1 = Math.min(grid.i0 + grid.width - 1, Math.ceil(bounds.max[0] / cell - EPS) - 1);
  const k0 = Math.max(grid.k0, Math.floor(bounds.min[2] / cell + EPS));
  const k1 = Math.min(grid.k0 + grid.depth - 1, Math.ceil(bounds.max[2] / cell - EPS) - 1);
  const [width, depth] = [Math.max(0, i1 - i0 + 1), Math.max(0, k1 - k0 + 1)];
  const columns = [];
  for (let k = k0; k < k0 + depth; k++) for (let i = i0; i < i0 + width; i++) columns.push(grid.columns[(k - grid.k0) * grid.width + (i - grid.i0)]);
  return { ...grid, i0, k0, width, depth, columns };
}

export function levelSource(grid) {
  let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
  grid.columns.forEach((spans, at) => {
    if (!spans.length) return;
    const [i, k] = [at % grid.width, Math.floor(at / grid.width)];
    [a0, a1, b0, b1] = [Math.min(a0, i), Math.max(a1, i), Math.min(b0, k), Math.max(b1, k)];
  });
  const parts = [];
  const i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); parts.push(b); };
  i32(grid.i0 + a0);
  i32(grid.k0 + b0);
  i32(a1 - a0 + 1);
  i32(b1 - b0 + 1);
  for (let k = b0; k <= b1; k++) {
    for (let i = a0; i <= a1; i++) {
      const spans = grid.columns[k * grid.width + i];
      i32(spans.length);
      for (const [lo, hi, ny] of spans) { i32(lo); i32(hi); i32(Math.floor(ny * 1e4 + 0.5)); }
    }
  }
  return createHash('sha256').update(Buffer.concat(parts)).digest();
}

function painted(spans) {
  const out = [];
  for (const span of spans) {
    const last = out[out.length - 1];
    if (last && span[0] < last[1]) out[out.length - 1] = span;
    else out.push(span);
  }
  return out;
}

function merged(spans) {
  if (!spans.length) return spans;
  const sorted = spans.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const out = [];
  for (const [lo, hi, ny] of sorted) {
    const last = out[out.length - 1];
    if (last && lo <= last[1]) {
      if (hi > last[1]) [last[1], last[2]] = [hi, ny];
      else if (hi === last[1] && ny > last[2]) last[2] = ny;
    } else out.push([lo, hi, ny]);
  }
  return out;
}
