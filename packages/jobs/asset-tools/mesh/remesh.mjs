import { Refused } from './gltf.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(dot(a, a));
const unit = (a) => { const l = len(a); return l > 0 ? scale(a, 1 / l) : [0, 0, 0]; };
const point = (positions, i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
const KEY = 67108864;
const EDGE = 1e-9;
const edgeKey = (a, b) => (a < b ? a * KEY + b : b * KEY + a);

function closestOnTriangle(p, a, b, c) {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0]; }
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return [0, 1 - w, w]; }
  const denom = va + vb + vc;
  if (!(denom > 0)) {
    const ends = [[a, [1, 0, 0]], [b, [0, 1, 0]], [c, [0, 0, 1]]];
    return ends.reduce((best, e) => (len(sub(p, e[0])) < len(sub(p, best[0])) ? e : best))[1];
  }
  const v = vb / denom;
  const w = vc / denom;
  return [1 - v - w, v, w];
}

function closestOnSegment(p, a, b) {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2)) : 0;
  return [1 - t, t, 0];
}

class Surface {
  constructor(corners) {
    this.corners = corners;
    const n = corners.length;
    this.count = n;
    const centre = new Float64Array(n * 3);
    this.lo = new Float64Array(n * 3);
    this.hi = new Float64Array(n * 3);
    for (let t = 0; t < n; t++) {
      for (let k = 0; k < 3; k++) {
        const vs = corners[t].map((c) => c[k]);
        this.lo[t * 3 + k] = Math.min(...vs);
        this.hi[t * 3 + k] = Math.max(...vs);
        centre[t * 3 + k] = (this.lo[t * 3 + k] + this.hi[t * 3 + k]) / 2;
      }
    }
    this.order = Int32Array.from({ length: n }, (_, i) => i);
    this.box = [];
    this.left = [];
    this.right = [];
    this.start = [];
    this.end = [];
    if (n) this.build(0, n, centre);
  }

  build(s, e, centre) {
    const node = this.box.length;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = s; i < e; i++) {
      const t = this.order[i];
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], this.lo[t * 3 + k]); hi[k] = Math.max(hi[k], this.hi[t * 3 + k]); }
    }
    this.box.push([lo, hi]);
    this.left.push(-1);
    this.right.push(-1);
    this.start.push(s);
    this.end.push(e);
    if (e - s <= 4) return node;
    const ext = sub(hi, lo);
    const axis = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
    const slice = Array.from(this.order.subarray(s, e)).sort((a, b) => centre[a * 3 + axis] - centre[b * 3 + axis] || a - b);
    this.order.set(slice, s);
    const m = (s + e) >> 1;
    this.left[node] = this.build(s, m, centre);
    this.right[node] = this.build(m, e, centre);
    return node;
  }

  boxDistance2(node, p) {
    const [lo, hi] = this.box[node];
    let d = 0;
    for (let k = 0; k < 3; k++) {
      const x = p[k] < lo[k] ? lo[k] - p[k] : p[k] > hi[k] ? p[k] - hi[k] : 0;
      d += x * x;
    }
    return d;
  }

  nearest(p) {
    let best = { d2: Infinity, t: -1, bary: null, at: null };
    if (!this.count) return best;
    const stack = [0];
    while (stack.length) {
      const node = stack.pop();
      if (this.boxDistance2(node, p) > best.d2) continue;
      if (this.left[node] < 0) {
        for (let i = this.start[node]; i < this.end[node]; i++) {
          const t = this.order[i];
          const [a, b, c] = this.corners[t];
          const bary = c === b ? closestOnSegment(p, a, b) : closestOnTriangle(p, a, b, c);
          const at = [0, 1, 2].map((k) => a[k] * bary[0] + b[k] * bary[1] + c[k] * bary[2]);
          const d = sub(p, at);
          const d2 = dot(d, d);
          if (d2 < best.d2 || (d2 === best.d2 && t < best.t)) best = { d2, t, bary, at };
        }
      } else {
        const l = this.left[node];
        const r = this.right[node];
        if (this.boxDistance2(l, p) <= this.boxDistance2(r, p)) { stack.push(r, l); } else { stack.push(l, r); }
      }
    }
    return best;
  }

  crossings(o, d) {
    const hits = [];
    if (!this.count) return hits;
    const inv = d.map((x) => 1 / x);
    const stack = [0];
    while (stack.length) {
      const node = stack.pop();
      const [lo, hi] = this.box[node];
      let near = 0;
      let far = Infinity;
      for (let k = 0; k < 3; k++) {
        let a = (lo[k] - o[k]) * inv[k];
        let b = (hi[k] - o[k]) * inv[k];
        if (a > b) [a, b] = [b, a];
        if (a > near) near = a;
        if (b < far) far = b;
      }
      if (!(near <= far)) continue;
      if (this.left[node] < 0) {
        for (let i = this.start[node]; i < this.end[node]; i++) {
          const [a, b, c] = this.corners[this.order[i]];
          const e1 = sub(b, a);
          const e2 = sub(c, a);
          const q = cross(d, e2);
          const det = dot(e1, q);
          if (Math.abs(det) < 1e-300) continue;
          const s = sub(o, a);
          const u = dot(s, q) / det;
          if (u < -EDGE || u > 1 + EDGE) continue;
          const r = cross(s, e1);
          const v = dot(d, r) / det;
          if (v < -EDGE || u + v > 1 + EDGE) continue;
          const t = dot(e2, r) / det;
          if (t > 0) hits.push(t);
        }
      } else {
        stack.push(this.left[node], this.right[node]);
      }
    }
    hits.sort((a, b) => a - b);
    return hits;
  }
}

const distinct = (hits, tolerance) => hits.filter((t, i) => i === 0 || t - hits[i - 1] > tolerance);

function triangleCorners(positions, indices) {
  const out = [];
  for (let t = 0; t < indices.length; t += 3) out.push([point(positions, indices[t]), point(positions, indices[t + 1]), point(positions, indices[t + 2])]);
  return out;
}

function boundsOf(positions) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], positions[i + k]); hi[k] = Math.max(hi[k], positions[i + k]); }
  return { lo, hi, centre: scale(add(lo, hi), 0.5), size: sub(hi, lo) };
}

function areaOf(positions, indices) {
  let a = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const p = point(positions, indices[t]);
    a += len(cross(sub(point(positions, indices[t + 1]), p), sub(point(positions, indices[t + 2]), p))) / 2;
  }
  return a;
}

function signedVolume(positions, indices) {
  let v = 0;
  for (let t = 0; t < indices.length; t += 3) v += dot(point(positions, indices[t]), cross(point(positions, indices[t + 1]), point(positions, indices[t + 2])));
  return v / 6;
}

function boxDivisions(size, faces) {
  const e = size.map((x) => Math.max(x, 1e-9 * Math.max(...size, 1e-9)));
  const s = Math.sqrt(faces / (2 * (e[0] * e[1] + e[1] * e[2] + e[2] * e[0])));
  const ideal = e.map((x) => Math.max(1, x * s));
  let best = null;
  const around = (x) => { const r = Math.round(x); return [r - 2, r - 1, r, r + 1, r + 2].filter((v) => v >= 1); };
  for (const a of around(ideal[0])) {
    for (const b of around(ideal[1])) {
      for (const c of around(ideal[2])) {
        const count = 2 * (a * b + b * c + c * a);
        const miss = Math.abs(count - faces);
        const shape = Math.abs(Math.log(a / ideal[0])) + Math.abs(Math.log(b / ideal[1])) + Math.abs(Math.log(c / ideal[2]));
        if (!best || miss < best.miss || (miss === best.miss && shape < best.shape)) best = { a, b, c, miss, shape };
      }
    }
  }
  return [best.a, best.b, best.c];
}

function singleCrossing(surface, o, d, tolerance) {
  const side = unit(Math.abs(d[0]) < 0.9 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0]));
  const other = cross(d, side);
  const tilt = 1e-7;
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) {
    const ray = unit(add(d, add(scale(side, a * tilt), scale(other, b * tilt))));
    const hits = distinct(surface.crossings(o, ray), tolerance);
    if (hits.length === 1) return add(o, scale(ray, hits[0]));
  }
  return undefined;
}

function quadLayout(source, faces) {
  const { centre, size } = boundsOf(source.positions);
  const [na, nb, nc] = boxDivisions(size, faces);
  const n = [na, nb, nc];
  const half = size.map((x) => Math.max(x, 1e-9) / 2);
  const surface = new Surface(triangleCorners(source.positions, source.indices));
  const tolerance = 1e-9 * Math.max(...size);
  const through = surface.crossings(centre, unit([0.5773502691896258, 0.5773502691896258, 0.5773502691896258]));
  if (distinct(through, tolerance).length % 2 === 0) throw new Refused('quad mode projects from the centre of the mesh\'s bounds, which lies outside the mesh; remesh it in voxel or isotropic mode');
  const index = new Map();
  const positions = [];
  const lattice = [];
  const warp = (i, m) => Math.tan((Math.PI / 4) * (-1 + (2 * i) / m));
  const vertex = (i, j, k) => {
    const key = (i * (nb + 1) + j) * (nc + 1) + k;
    let at = index.get(key);
    if (at !== undefined) return at;
    const cube = [warp(i, na), warp(j, nb), warp(k, nc)];
    const d = unit([cube[0] * half[0], cube[1] * half[1], cube[2] * half[2]]);
    const hit = singleCrossing(surface, centre, d, tolerance);
    if (!hit) throw new Refused(`quad mode needs a mesh every ray from its bounds' centre crosses once, and the ray toward (${d.map((x) => x.toFixed(3)).join(', ')}) doesn't; remesh it in voxel or isotropic mode`);
    at = positions.length;
    positions.push(hit);
    lattice.push([i, j, k]);
    index.set(key, at);
    return at;
  };
  const quads = [];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    for (const side of [0, n[axis]]) {
      for (let a = 0; a < n[u]; a++) {
        for (let b = 0; b < n[v]; b++) {
          const at = (da, db) => { const c = [0, 0, 0]; c[axis] = side; c[u] = a + da; c[v] = b + db; return vertex(c[0], c[1], c[2]); };
          const quad = side === 0 ? [at(0, 0), at(0, 1), at(1, 1), at(1, 0)] : [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
          quads.push(quad);
        }
      }
    }
  }
  return { positions, quads, surface };
}

function quadNeighbours(count, quads) {
  const sets = Array.from({ length: count }, () => new Set());
  for (const q of quads) for (let k = 0; k < 4; k++) { sets[q[k]].add(q[(k + 1) % 4]); sets[q[k]].add(q[(k + 3) % 4]); }
  return sets.map((s) => [...s].sort((a, b) => a - b));
}

function quadNormal(positions, q) {
  return cross(sub(positions[q[2]], positions[q[0]]), sub(positions[q[3]], positions[q[1]]));
}

function relaxQuads(positions, quads, surface, passes) {
  const near = quadNeighbours(positions.length, quads);
  for (let pass = 0; pass < passes; pass++) {
    const normals = positions.map(() => [0, 0, 0]);
    for (const q of quads) { const nq = quadNormal(positions, q); for (const v of q) normals[v] = add(normals[v], nq); }
    const moved = positions.map((p, v) => {
      if (near[v].length !== 4) return p;
      const mean = scale(near[v].reduce((s, w) => add(s, positions[w]), [0, 0, 0]), 1 / near[v].length);
      const n = unit(normals[v]);
      let delta = sub(mean, p);
      delta = sub(delta, scale(n, dot(delta, n)));
      return surface.nearest(add(p, scale(delta, 0.5))).at;
    });
    for (let v = 0; v < positions.length; v++) positions[v] = moved[v];
  }
}

function splitQuads(positions, quads, surface) {
  const indices = [];
  const off = (x, y) => { const m = scale(add(x, y), 0.5); return surface.nearest(m).d2; };
  for (const q of quads) {
    const [a, b, c, d] = q.map((v) => positions[v]);
    if (off(a, c) <= off(b, d)) indices.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    else indices.push(q[0], q[1], q[3], q[1], q[2], q[3]);
  }
  return indices;
}

function polarLayout(source, faces, axis) {
  const { centre, size } = boundsOf(source.positions);
  const surface = new Surface(triangleCorners(source.positions, source.indices));
  const tolerance = 1e-9 * Math.max(...size);
  const rings = Math.max(3, Math.round(Math.sqrt(faces / 2)));
  const segments = Math.max(3, Math.round(faces / rings));
  const u = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  const toward = (polar, around) => { const d = [0, 0, 0]; d[axis] = Math.cos(polar); d[u] = Math.sin(polar) * Math.cos(around); d[v] = Math.sin(polar) * Math.sin(around); return d; };
  const cast = (d) => {
    const hit = singleCrossing(surface, centre, d, tolerance);
    if (!hit) throw new Refused(`quad mode needs a mesh every ray from its bounds' centre crosses once, and the ray toward (${d.map((x) => x.toFixed(3)).join(', ')}) doesn't; remesh it in voxel or isotropic mode`);
    return hit;
  };
  const positions = [cast(toward(0, 0))];
  for (let r = 1; r < rings; r++) for (let s = 0; s < segments; s++) positions.push(cast(toward((Math.PI * r) / rings, (2 * Math.PI * s) / segments)));
  positions.push(cast(toward(Math.PI, 0)));
  const at = (r, s) => 1 + (r - 1) * segments + (s % segments);
  const south = positions.length - 1;
  const quads = [];
  const fans = [];
  for (let s = 0; s < segments; s++) fans.push([0, at(1, s + 1), at(1, s)], [south, at(rings - 1, s), at(rings - 1, s + 1)]);
  for (let r = 1; r < rings - 1; r++) for (let s = 0; s < segments; s++) quads.push([at(r, s), at(r, s + 1), at(r + 1, s + 1), at(r + 1, s)]);
  return { positions, quads, fans, surface };
}

function deviation(source, positions, indices) {
  const out = new Surface(triangleCorners(positions, indices));
  const back = new Surface(triangleCorners(source.positions, source.indices));
  let worst = 0;
  for (let i = 0; i < source.positions.length / 3; i++) worst = Math.max(worst, out.nearest(point(source.positions, i)).d2);
  for (let t = 0; t < indices.length; t += 3) {
    const c = [0, 1, 2].map((k) => (positions[indices[t] * 3 + k] + positions[indices[t + 1] * 3 + k] + positions[indices[t + 2] * 3 + k]) / 3);
    worst = Math.max(worst, back.nearest(c).d2);
  }
  return Math.sqrt(worst);
}

function remeshQuad(source, params) {
  const faces = params.faces ?? (params.target_edge ? Math.max(6, Math.round(areaOf(source.positions, source.indices) / (params.target_edge * params.target_edge))) : undefined);
  if (!faces) throw new Refused('quad mode needs faces or target_edge');
  const outward = signedVolume(source.positions, source.indices) >= 0;
  const orient = (q) => (outward ? q : [...q].reverse());
  const candidates = [];
  const box = quadLayout(source, faces);
  relaxQuads(box.positions, box.quads, box.surface, 4);
  candidates.push({ positions: box.positions, quads: box.quads.map(orient), fans: [], surface: box.surface });
  for (let axis = 0; axis < 3; axis++) {
    const polar = polarLayout(source, faces, axis);
    candidates.push({ ...polar, quads: polar.quads.map(orient), fans: polar.fans.map(orient) });
  }
  let best;
  for (const c of candidates) {
    const indices = Uint32Array.from([...splitQuads(c.positions, c.quads, c.surface), ...c.fans.flat()]);
    const positions = Float64Array.from(c.positions.flat());
    const off = deviation(source, positions, indices);
    if (!best || off < best.off) best = { off, positions, indices, quads: c.quads.length };
  }
  return { positions: best.positions, indices: best.indices, quads: best.quads };
}

function weldNear(positions, indices) {
  const { size } = boundsOf(positions);
  const tolerance = 1e-9 * Math.max(len(size), 1e-30);
  const cellOf = (p) => p.map((x) => Math.floor(x / tolerance));
  const grid = new Map();
  const out = [];
  const remap = new Int32Array(positions.length / 3);
  for (let i = 0; i < positions.length / 3; i++) {
    const p = point(positions, i);
    const c = cellOf(p);
    let w = -1;
    for (let x = -1; x <= 1 && w < 0; x++) for (let y = -1; y <= 1 && w < 0; y++) for (let z = -1; z <= 1 && w < 0; z++) {
      for (const j of grid.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) if (len(sub(p, out[j])) <= tolerance) { w = j; break; }
    }
    if (w < 0) {
      w = out.length;
      out.push(p);
      const key = c.join(',');
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(w);
    }
    remap[i] = w;
  }
  const faces = [];
  for (let t = 0; t < indices.length; t += 3) {
    const f = [remap[indices[t]], remap[indices[t + 1]], remap[indices[t + 2]]];
    if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) faces.push(f);
  }
  return { points: out, faces };
}

class Working {
  constructor(points, faces, sharp) {
    this.p = points.map((x) => [...x]);
    this.f = faces.map((x) => [...x]);
    this.alive = faces.map(() => true);
    this.vertexAlive = points.map(() => true);
    this.vf = points.map(() => []);
    this.f.forEach((f, i) => f.forEach((v) => this.vf[v].push(i)));
    this.feature = new Set();
    const edgeFaces = new Map();
    this.f.forEach((f, i) => { for (let k = 0; k < 3; k++) { const key = edgeKey(f[k], f[(k + 1) % 3]); if (!edgeFaces.has(key)) edgeFaces.set(key, []); edgeFaces.get(key).push(i); } });
    const limit = Math.cos((sharp * Math.PI) / 180);
    for (const [key, fs] of [...edgeFaces].sort((a, b) => a[0] - b[0])) {
      if (fs.length !== 2) { this.feature.add(key); continue; }
      if (dot(unit(this.normal(fs[0])), unit(this.normal(fs[1]))) < limit) this.feature.add(key);
    }
    this.segments = [...this.feature].map((key) => [this.p[Math.floor(key / KEY)], this.p[key % KEY]]);
    const turned = new Float64Array(points.length);
    for (const f of this.f) for (let k = 0; k < 3; k++) {
      const u = unit(sub(this.p[f[(k + 1) % 3]], this.p[f[k]]));
      const w = unit(sub(this.p[f[(k + 2) % 3]], this.p[f[k]]));
      turned[f[k]] += Math.acos(Math.max(-1, Math.min(1, dot(u, w))));
    }
    const cone = 2 * Math.PI * (1 - Math.cos((sharp * Math.PI) / 360));
    this.cones = this.p.map((_, v) => v).filter((v) => this.vf[v].length && Math.abs(2 * Math.PI - turned[v]) > cone);
  }

  normal(i) {
    const [a, b, c] = this.f[i].map((v) => this.p[v]);
    return cross(sub(b, a), sub(c, a));
  }

  facesOf(v) {
    const live = this.vf[v].filter((i, k, all) => this.alive[i] && this.f[i].includes(v) && all.indexOf(i) === k);
    this.vf[v] = live;
    return live;
  }

  neighbours(v) {
    const s = new Set();
    for (const i of this.facesOf(v)) for (const w of this.f[i]) if (w !== v) s.add(w);
    return [...s].sort((a, b) => a - b);
  }

  edgeFaces(a, b) {
    return this.facesOf(a).filter((i) => this.f[i].includes(b));
  }

  edges() {
    const seen = new Set();
    const out = [];
    this.f.forEach((f, i) => {
      if (!this.alive[i]) return;
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(f[k], f[(k + 1) % 3]);
        if (!seen.has(key)) { seen.add(key); out.push([Math.min(f[k], f[(k + 1) % 3]), Math.max(f[k], f[(k + 1) % 3])]); }
      }
    });
    return out;
  }

  featureDegree() {
    const d = new Int32Array(this.p.length);
    for (const key of this.feature) { d[Math.floor(key / KEY)]++; d[key % KEY]++; }
    for (const v of this.cones) d[v] = Math.max(d[v], 3);
    return d;
  }

  addVertex(at) {
    this.p.push(at);
    this.vf.push([]);
    this.vertexAlive.push(true);
    return this.p.length - 1;
  }

  addFace(f) {
    this.f.push(f);
    this.alive.push(true);
    for (const v of f) this.vf[v].push(this.f.length - 1);
    return this.f.length - 1;
  }

  split(a, b, touched) {
    const fs = this.edgeFaces(a, b);
    if (fs.some((i) => touched.has(i))) return false;
    const m = this.addVertex(scale(add(this.p[a], this.p[b]), 0.5));
    for (const i of fs) {
      const f = this.f[i];
      const k = f.findIndex((v, j) => (v === a && f[(j + 1) % 3] === b) || (v === b && f[(j + 1) % 3] === a));
      const [x, y, z] = [f[k], f[(k + 1) % 3], f[(k + 2) % 3]];
      this.f[i] = [x, m, z];
      this.vf[m].push(i);
      touched.add(i);
      touched.add(this.addFace([m, y, z]));
    }
    const key = edgeKey(a, b);
    if (this.feature.has(key)) { this.feature.delete(key); this.feature.add(edgeKey(a, m)); this.feature.add(edgeKey(m, b)); }
    return true;
  }

  collapse(a, b, high, touched, degree) {
    if (degree[a] === 1 || degree[a] > 2) return false;
    if (degree[a] === 2 && !this.feature.has(edgeKey(a, b))) return false;
    const fa = this.facesOf(a);
    if (fa.some((i) => touched.has(i)) || this.facesOf(b).some((i) => touched.has(i))) return false;
    const shared = this.edgeFaces(a, b);
    if (shared.length !== 2) return false;
    const na = this.neighbours(a);
    const nb = new Set(this.neighbours(b));
    const common = na.filter((w) => nb.has(w));
    if (common.length !== 2) return false;
    if (na.length <= 3 || nb.size <= 3) return false;
    const target = this.p[b];
    for (const w of na) if (w !== b && len(sub(this.p[w], target)) > high) return false;
    for (const i of fa) {
      if (shared.includes(i)) continue;
      const before = unit(this.normal(i));
      const f = this.f[i].map((v) => (v === a ? b : v));
      const [p, q, r] = f.map((v) => this.p[v]);
      const after = cross(sub(q, p), sub(r, p));
      if (len(after) === 0 || dot(unit(after), before) < 0.5) return false;
    }
    for (const i of shared) { this.alive[i] = false; touched.add(i); }
    for (const i of fa) {
      if (shared.includes(i)) continue;
      this.f[i] = this.f[i].map((v) => (v === a ? b : v));
      this.vf[b].push(i);
      touched.add(i);
    }
    for (const w of na) {
      const key = edgeKey(a, w);
      if (this.feature.has(key)) { this.feature.delete(key); if (w !== b) this.feature.add(edgeKey(b, w)); }
    }
    this.vf[a] = [];
    this.vertexAlive[a] = false;
    return true;
  }

  flip(a, b, valence, target, touched) {
    if (this.feature.has(edgeKey(a, b))) return false;
    const fs = this.edgeFaces(a, b);
    if (fs.length !== 2 || fs.some((i) => touched.has(i))) return false;
    const apex = (i, from, to) => { const f = this.f[i]; const k = f.findIndex((v, j) => v === from && f[(j + 1) % 3] === to); return k < 0 ? -1 : f[(k + 2) % 3]; };
    let [f1, f2] = fs;
    let c = apex(f1, a, b);
    let d = apex(f2, b, a);
    if (c < 0 || d < 0) { [f1, f2] = [f2, f1]; c = apex(f1, a, b); d = apex(f2, b, a); }
    if (c < 0 || d < 0 || c === d) return false;
    if (this.neighbours(c).includes(d)) return false;
    const dev = (v, x) => Math.abs(x - target[v]);
    const before = dev(a, valence[a]) + dev(b, valence[b]) + dev(c, valence[c]) + dev(d, valence[d]);
    const after = dev(a, valence[a] - 1) + dev(b, valence[b] - 1) + dev(c, valence[c] + 1) + dev(d, valence[d] + 1);
    if (after >= before) return false;
    const n = unit(add(unit(this.normal(f1)), unit(this.normal(f2))));
    const t1 = [c, a, d];
    const t2 = [d, b, c];
    for (const t of [t1, t2]) {
      const [p, q, r] = t.map((v) => this.p[v]);
      const m = cross(sub(q, p), sub(r, p));
      if (len(m) === 0 || dot(unit(m), n) < 0.5) return false;
    }
    this.f[f1] = t1;
    this.f[f2] = t2;
    this.vf[c].push(f2);
    this.vf[d].push(f1);
    valence[a]--; valence[b]--; valence[c]++; valence[d]++;
    touched.add(f1);
    touched.add(f2);
    return true;
  }

  compact() {
    const remap = new Int32Array(this.p.length).fill(-1);
    const positions = [];
    const indices = [];
    this.f.forEach((f, i) => {
      if (!this.alive[i]) return;
      for (const v of f) {
        if (remap[v] < 0) { remap[v] = positions.length / 3; positions.push(...this.p[v]); }
        indices.push(remap[v]);
      }
    });
    return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices) };
  }
}

function remeshIsotropic(source, params) {
  const area = areaOf(source.positions, source.indices);
  const edge = params.target_edge ?? (params.faces ? Math.sqrt((4 * area) / (Math.sqrt(3) * params.faces)) : undefined);
  if (!edge) throw new Refused('isotropic mode needs target_edge or faces');
  const { points, faces } = weldNear(source.positions, source.indices);
  const m = new Working(points, faces, params.sharp ?? 30);
  const surface = new Surface(triangleCorners(source.positions, source.indices));
  const lines = new Surface(m.segments.map(([a, b]) => [a, b, b]));
  const high = (4 / 3) * edge;
  const low = (4 / 5) * edge;
  const lengthOf = ([a, b]) => len(sub(m.p[a], m.p[b]));
  for (let round = 0; round < 8; round++) {
    for (let pass = 0; pass < 12; pass++) {
      const touched = new Set();
      const long = m.edges().map((e) => [e, lengthOf(e)]).filter(([, l]) => l > high).sort((x, y) => y[1] - x[1] || x[0][0] - y[0][0] || x[0][1] - y[0][1]);
      if (!long.length) break;
      for (const [[a, b]] of long) m.split(a, b, touched);
    }
    for (let pass = 0; pass < 6; pass++) {
      const touched = new Set();
      const degree = m.featureDegree();
      const short = m.edges().map((e) => [e, lengthOf(e)]).filter(([, l]) => l < low).sort((x, y) => x[1] - y[1] || x[0][0] - y[0][0] || x[0][1] - y[0][1]);
      let done = 0;
      for (const [[a, b]] of short) {
        if (!m.vertexAlive[a] || !m.vertexAlive[b]) continue;
        if (degree[a] <= degree[b] ? m.collapse(a, b, high, touched, degree) : m.collapse(b, a, high, touched, degree)) done++;
        else if (degree[a] === degree[b] && m.collapse(b, a, high, touched, degree)) done++;
      }
      if (!done) break;
    }
    const degree = m.featureDegree();
    const valence = new Int32Array(m.p.length);
    for (const [a, b] of m.edges()) { valence[a]++; valence[b]++; }
    const target = Int32Array.from(degree, (d) => (d ? 4 : 6));
    for (let pass = 0; pass < 4; pass++) {
      const touched = new Set();
      let done = 0;
      for (const [a, b] of m.edges()) if (m.flip(a, b, valence, target, touched)) done++;
      if (!done) break;
    }
    const normals = m.p.map(() => [0, 0, 0]);
    m.f.forEach((f, i) => { if (m.alive[i]) { const n = m.normal(i); for (const v of f) normals[v] = add(normals[v], n); } });
    const featureNeighbours = m.p.map(() => []);
    for (const key of m.feature) { const a = Math.floor(key / KEY); const b = key % KEY; featureNeighbours[a].push(b); featureNeighbours[b].push(a); }
    const next = m.p.map((p, v) => {
      if (!m.vertexAlive[v]) return p;
      if (degree[v] === 1 || degree[v] > 2) return p;
      if (degree[v] === 2) {
        const mean = scale(add(m.p[featureNeighbours[v][0]], m.p[featureNeighbours[v][1]]), 0.5);
        return lines.nearest(add(p, scale(sub(mean, p), 0.5))).at;
      }
      const near = m.neighbours(v);
      if (!near.length) return p;
      const mean = scale(near.reduce((s, w) => add(s, m.p[w]), [0, 0, 0]), 1 / near.length);
      const n = unit(normals[v]);
      let delta = sub(mean, p);
      delta = sub(delta, scale(n, dot(delta, n)));
      return surface.nearest(add(p, scale(delta, 0.5))).at;
    });
    m.p = next;
  }
  const tolerance = ((params.max_error ?? 0.005) * len(boundsOf(source.positions).size)) / 2;
  const shortest = edge / 16;
  for (let pass = 0; pass < 8; pass++) {
    const touched = new Set();
    const off = (q) => surface.nearest(q).d2 > tolerance * tolerance;
    const far = new Map();
    m.f.forEach((f, i) => {
      if (!m.alive[i]) return;
      const [a, b, c] = f.map((v) => m.p[v]);
      const samples = [scale(add(add(a, b), c), 1 / 3), scale(add(a, b), 0.5), scale(add(b, c), 0.5), scale(add(c, a), 0.5)];
      if (!samples.some(off)) return;
      const [x, y] = [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]].sort((e, g) => lengthOf(g) - lengthOf(e) || Math.min(...e) - Math.min(...g))[0];
      if (lengthOf([x, y]) > shortest) far.set(edgeKey(x, y), [Math.min(x, y), Math.max(x, y)]);
    });
    if (!far.size) break;
    for (const key of [...far.keys()].sort((x, y) => x - y)) {
      const [x, y] = far.get(key);
      if (m.split(x, y, touched)) m.p[m.p.length - 1] = surface.nearest(m.p[m.p.length - 1]).at;
    }
  }
  return m.compact();
}

function insideGrid(surface, lo, step, counts, tolerance) {
  const [nx, ny, nz] = counts;
  const inside = new Uint8Array(nx * ny * nz);
  const ey = step * 1.4142135623730951e-6;
  const ez = step * 1.7320508075688772e-6;
  const ox = lo[0] - step;
  for (let j = 0; j < ny; j++) {
    for (let k = 0; k < nz; k++) {
      const y = lo[1] + j * step + ey;
      const z = lo[2] + k * step + ez;
      const hits = distinct(surface.crossings([ox, y, z], [1, 0, 0]), tolerance).map((t) => ox + t);
      let h = 0;
      for (let i = 0; i < nx; i++) {
        const x = lo[0] + i * step;
        while (h < hits.length && hits[h] < x) h++;
        inside[(i * ny + j) * nz + k] = h % 2;
      }
    }
  }
  return inside;
}

function surfaceNets(source, surface, step) {
  const b = boundsOf(source.positions);
  const lo = sub(b.lo, [step * 1.5, step * 1.5, step * 1.5]);
  const counts = b.size.map((s) => Math.ceil((s + 3 * step) / step) + 1);
  const [nx, ny, nz] = counts;
  const inside = insideGrid(surface, lo, step, counts, 1e-12 * Math.max(...b.size));
  const at = (i, j, k) => inside[(i * ny + j) * nz + k];
  const node = (i, j, k) => [lo[0] + i * step, lo[1] + j * step, lo[2] + k * step];
  const cells = new Map();
  const positions = [];
  const cellVertex = (i, j, k) => {
    const key = (i * ny + j) * nz + k;
    let v = cells.get(key);
    if (v !== undefined) return v;
    let sum = [0, 0, 0];
    let n = 0;
    for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) {
      const pairs = [[[0, a, c], [1, a, c]], [[a, 0, c], [a, 1, c]], [[a, c, 0], [a, c, 1]]];
      for (const [p, q] of pairs) {
        if (at(i + p[0], j + p[1], k + p[2]) !== at(i + q[0], j + q[1], k + q[2])) {
          sum = add(sum, scale(add(node(i + p[0], j + p[1], k + p[2]), node(i + q[0], j + q[1], k + q[2])), 0.5));
          n++;
        }
      }
    }
    v = positions.length;
    positions.push(surface.nearest(scale(sum, 1 / n)).at);
    cells.set(key, v);
    return v;
  };
  const quads = [];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const w = (axis + 2) % 3;
    const n = counts;
    for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
      const c = [i, j, k];
      if (c[axis] + 1 >= n[axis] || c[u] < 1 || c[w] < 1) continue;
      const d = [...c];
      d[axis]++;
      const first = at(c[0], c[1], c[2]);
      if (first === at(d[0], d[1], d[2])) continue;
      const cell = (du, dw) => { const x = [...c]; x[u] -= du; x[w] -= dw; return cellVertex(x[0], x[1], x[2]); };
      const ring = [cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)];
      quads.push(first ? ring : [ring[0], ring[3], ring[2], ring[1]]);
    }
  }
  return { positions, quads };
}

function remeshVoxel(source, params) {
  const surface = new Surface(triangleCorners(source.positions, source.indices));
  let step = params.voxel ?? params.target_edge;
  let made;
  if (step) {
    made = surfaceNets(source, surface, step);
  } else if (params.faces) {
    step = Math.sqrt(areaOf(source.positions, source.indices) / params.faces);
    for (let tries = 0; tries < 4; tries++) {
      made = surfaceNets(source, surface, step);
      if (Math.abs(made.quads.length - params.faces) <= 0.02 * params.faces) break;
      step *= Math.sqrt(made.quads.length / params.faces);
    }
  } else {
    throw new Refused('voxel mode needs voxel, target_edge or faces');
  }
  if (!made.quads.length) throw new Refused(`voxel mode at ${step} m finds no surface: the voxel is larger than the mesh`);
  const outward = signedVolume(source.positions, source.indices) >= 0;
  const quads = outward ? made.quads : made.quads.map((q) => [q[0], q[3], q[2], q[1]]);
  return { positions: Float64Array.from(made.positions.flat()), indices: Uint32Array.from(splitQuads(made.positions, quads, surface)), quads: quads.length, voxel: step };
}

function charts(indices, count) {
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const first = new Int32Array(count).fill(-1);
  for (let t = 0; t < indices.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const v = indices[t * 3 + k];
      if (first[v] < 0) first[v] = t;
      else { const a = root(t); const b = root(first[v]); parent[Math.max(a, b)] = Math.min(a, b); }
    }
  }
  const number = new Map();
  return Array.from({ length: count }, (_, t) => { const r = root(t); if (!number.has(r)) number.set(r, number.size); return number.get(r); });
}

const uvArea2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function transferUv(source, out) {
  const triangleCount = source.indices.length / 3;
  const chartOf = charts(source.indices, triangleCount);
  const uv = (i) => [source.uv0[i * 2], source.uv0[i * 2 + 1]];
  const chartCount = Math.max(...chartOf) + 1;
  const members = Array.from({ length: chartCount }, () => []);
  chartOf.forEach((c, t) => members[c].push(t));
  const winding = new Float64Array(chartCount);
  const corners = triangleCorners(source.positions, source.indices);
  for (let t = 0; t < triangleCount; t++) {
    const s = uvArea2(uv(source.indices[t * 3]), uv(source.indices[t * 3 + 1]), uv(source.indices[t * 3 + 2]));
    winding[chartOf[t]] += Math.sign(s);
  }
  const whole = new Surface(corners);
  const perChart = members.map((ts) => ({ surface: new Surface(ts.map((t) => corners[t])), triangles: ts }));
  const uvAt = (t, bary) => {
    const [a, b, c] = [0, 1, 2].map((k) => uv(source.indices[t * 3 + k]));
    return [a[0] * bary[0] + b[0] * bary[1] + c[0] * bary[2], a[1] * bary[0] + b[1] * bary[1] + c[1] * bary[2]];
  };
  const planeBary = (p, [a, b, c]) => {
    const e1 = sub(b, a);
    const e2 = sub(c, a);
    const d = sub(p, a);
    const d11 = dot(e1, e1); const d12 = dot(e1, e2); const d22 = dot(e2, e2);
    const det = d11 * d22 - d12 * d12;
    if (!(Math.abs(det) > 0)) return [1, 0, 0];
    const v = (d22 * dot(d, e1) - d12 * dot(d, e2)) / det;
    const w = (d11 * dot(d, e2) - d12 * dot(d, e1)) / det;
    return [1 - v - w, v, w];
  };
  const keys = new Map();
  const positions = [];
  const uvs = [];
  const indices = [];
  const corner = (v, value) => {
    const key = `${v}:${value[0]}:${value[1]}`;
    let i = keys.get(key);
    if (i === undefined) { i = positions.length / 3; positions.push(out.positions[v * 3], out.positions[v * 3 + 1], out.positions[v * 3 + 2]); uvs.push(value[0], value[1]); keys.set(key, i); }
    return i;
  };
  for (let f = 0; f < out.indices.length; f += 3) {
    const vs = [out.indices[f], out.indices[f + 1], out.indices[f + 2]];
    const ps = vs.map((v) => point(out.positions, v));
    const centroid = scale(add(add(ps[0], ps[1]), ps[2]), 1 / 3);
    const home = whole.nearest(centroid).t;
    const chart = chartOf[home];
    const sign = Math.sign(winding[chart]) || 1;
    let values = ps.map((p) => { const hit = perChart[chart].surface.nearest(p); return uvAt(perChart[chart].triangles[hit.t], hit.bary); });
    if (Math.sign(uvArea2(values[0], values[1], values[2])) !== sign) values = ps.map((p) => uvAt(home, planeBary(p, corners[home])));
    for (let k = 0; k < 3; k++) indices.push(corner(vs[k], values[k]));
  }
  return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices), uv0: Float64Array.from(uvs) };
}

const MODES = { quad: remeshQuad, isotropic: remeshIsotropic, voxel: remeshVoxel };

export function remesh(params, source) {
  const run = MODES[params.mode];
  if (!run) throw new Refused(`remesh's mode is voxel, isotropic or quad, not ${JSON.stringify(params.mode)}`);
  const keep = params.keep ?? [];
  for (const name of keep) {
    if (name !== 'uv0') throw new Refused(`remesh keeps uv0 only, and keep names ${name}`);
    if (!source.uv0) throw new Refused('keep names uv0, which the source mesh doesn\'t carry; nothing was remeshed');
  }
  if (!source.indices.length) throw new Refused('the source mesh holds no triangles');
  const made = run(source, params);
  const out = keep.includes('uv0') ? { ...made, ...transferUv(source, made) } : made;
  const receipt = {
    mode: params.mode,
    error: deviation(source, out.positions, out.indices) / len(boundsOf(source.positions).size),
    triangles_in: source.indices.length / 3,
    triangles_out: out.indices.length / 3,
    vertices_out: out.positions.length / 3,
    ...(made.quads !== undefined && { quads: made.quads }),
    ...(made.voxel !== undefined && { voxel: made.voxel }),
    kept: keep,
  };
  return { positions: out.positions, indices: out.indices, ...(out.uv0 && { uv0: out.uv0 }), ...(made.quads !== undefined && { quads: made.quads }), receipt };
}
