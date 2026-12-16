import { linearOf, luminance, mulberry32, oklabOfLinear, seedOf } from './colour.mjs';
import { Refused, imageBytes, mix, placed, readGlb, surfacePoints, texturedTriangles } from './glb.mjs';
import { decodeImage, taps } from './image.mjs';

const CELL = 0.03;
const FLAT = 0.01;
const KEPT = 64;

function boxMip(image, size) {
  const out = new Float64Array(size * size * 3);
  for (let j = 0; j < size; j++) {
    const y0 = Math.floor((j * image.height) / size);
    const y1 = Math.max(y0 + 1, Math.ceil(((j + 1) * image.height) / size));
    for (let i = 0; i < size; i++) {
      const x0 = Math.floor((i * image.width) / size);
      const x1 = Math.max(x0 + 1, Math.ceil(((i + 1) * image.width) / size));
      const sum = [0, 0, 0];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum[c] += linearOf(image.data[(y * image.width + x) * 4 + c]);
      const n = (x1 - x0) * (y1 - y0);
      for (let c = 0; c < 3; c++) out[(j * size + i) * 3 + c] = sum[c] / n;
    }
  }
  return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};

function occluder(prims) {
  const tris = [];
  for (const p of prims) {
    for (const v of p.triangles) tris.push(p.world[v * 3], p.world[v * 3 + 1], p.world[v * 3 + 2]);
  }
  const n = tris.length / 9;
  const order = Array.from({ length: n }, (_, i) => i);
  const centre = (t, k) => (tris[t * 9 + k] + tris[t * 9 + 3 + k] + tris[t * 9 + 6 + k]) / 3;
  const nodes = [];
  const build = (s, e) => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = s; i < e; i++) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) {
      const x = tris[order[i] * 9 + v * 3 + k];
      lo[k] = Math.min(lo[k], x);
      hi[k] = Math.max(hi[k], x);
    }
    const id = nodes.length;
    nodes.push({ lo, hi, s, e, l: -1, r: -1 });
    if (e - s > 4) {
      const ext = sub(hi, lo);
      const axis = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
      const part = order.slice(s, e).sort((x, y) => centre(x, axis) - centre(y, axis) || x - y);
      order.splice(s, e - s, ...part);
      const m = (s + e) >> 1;
      nodes[id].l = build(s, m);
      nodes[id].r = build(m, e);
    }
    return id;
  };
  if (n) build(0, n);
  const hitsBox = (node, o, inv, far) => {
    let t0 = 0;
    let t1 = far;
    for (let k = 0; k < 3; k++) {
      let a = (node.lo[k] - o[k]) * inv[k];
      let b = (node.hi[k] - o[k]) * inv[k];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
      if (t0 > t1) return false;
    }
    return true;
  };
  const hitsTriangle = (t, o, d, near) => {
    const a = [tris[t * 9], tris[t * 9 + 1], tris[t * 9 + 2]];
    const e1 = [tris[t * 9 + 3] - a[0], tris[t * 9 + 4] - a[1], tris[t * 9 + 5] - a[2]];
    const e2 = [tris[t * 9 + 6] - a[0], tris[t * 9 + 7] - a[1], tris[t * 9 + 8] - a[2]];
    const p = cross(d, e2);
    const det = dot(e1, p);
    if (Math.abs(det) < 1e-18) return false;
    const s = sub(o, a);
    const u = dot(s, p) / det;
    if (u < 0 || u > 1) return false;
    const q = cross(s, e1);
    const v = dot(d, q) / det;
    if (v < 0 || u + v > 1) return false;
    return dot(e2, q) / det > near;
  };
  return (o, d, near) => {
    if (!n) return false;
    const inv = d.map((x) => 1 / x);
    const stack = [0];
    while (stack.length) {
      const node = nodes[stack.pop()];
      if (!hitsBox(node, o, inv, Infinity)) continue;
      if (node.l < 0) {
        for (let i = node.s; i < node.e; i++) if (hitsTriangle(order[i], o, d, near)) return true;
      } else stack.push(node.l, node.r);
    }
    return false;
  };
}

function solve(columns, y) {
  const q = [];
  const r = [];
  const kept = [];
  for (const [c, column] of columns.entries()) {
    const norm0 = dot2(column, column);
    if (norm0 <= 1e-10 * column.length) continue;
    const v = Float64Array.from(column);
    const rc = [];
    for (const qk of q) {
      const p = dot2(qk, v);
      rc.push(p);
      for (let i = 0; i < v.length; i++) v[i] -= p * qk[i];
    }
    const norm = Math.sqrt(dot2(v, v));
    if (norm * norm <= 1e-9 * norm0) continue;
    for (let i = 0; i < v.length; i++) v[i] /= norm;
    q.push(v);
    r.push([...rc, norm]);
    kept.push(c);
  }
  const qy = q.map((qk) => dot2(qk, y));
  const beta = new Array(q.length).fill(0);
  for (let j = q.length - 1; j >= 0; j--) {
    let s = qy[j];
    for (let l = j + 1; l < q.length; l++) s -= r[l][j] * beta[l];
    beta[j] = s / r[j][j];
  }
  const out = new Array(columns.length).fill(0);
  kept.forEach((c, j) => (out[c] = beta[j]));
  return out;
}

function dot2(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function fit(points, ungrouped) {
  const groups = new Map();
  for (const [i, p] of points.entries()) {
    const key = ungrouped ? '' : `${Math.floor(p.lab[1] / CELL)},${Math.floor(p.lab[2] / CELL)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const raw = [points.map((p) => p.ao), points.map((p) => p.n[0]), points.map((p) => p.n[1]), points.map((p) => p.n[2])];
  const ys = points.map((p) => p.y);
  const demeaned = raw.map(() => new Float64Array(points.length));
  const y = new Float64Array(points.length);
  const base = new Float64Array(points.length);
  for (const members of groups.values()) {
    const mean = (values) => members.reduce((s, i) => s + values[i], 0) / members.length;
    const my = mean(ys);
    const mx = raw.map(mean);
    for (const i of members) {
      base[i] = my;
      y[i] = ys[i] - my;
      raw.forEach((values, c) => (demeaned[c][i] = values[i] - mx[c]));
    }
  }
  const beta = solve(demeaned, y);
  let res = 0;
  const fitted = points.map((_, i) => {
    const f = base[i] + beta.reduce((s, b, c) => s + b * demeaned[c][i], 0);
    res += (ys[i] - f) ** 2;
    return f;
  });
  const total = dot2(y, y);
  return { explained: total > 1e-18 ? Math.max(0, 1 - res / total) : 0, direction: unit(beta.slice(1)), fitted };
}

function readSurface(glb, mip) {
  const file = readGlb(glb);
  const prims = placed(file);
  const triangles = texturedTriangles(file, prims);
  const maps = new Map();
  for (const { prim } of triangles) {
    const bc = prim.baseColour;
    if (maps.has(bc.texture)) continue;
    try {
      maps.set(bc.texture, { name: bc.name, texels: boxMip(decodeImage(imageBytes(file, bc.image)), mip) });
    } catch (error) {
      throw new Refused(`the base colour map ${bc.name} can't be sampled: ${error.message}`);
    }
  }
  return { prims, triangles, maps };
}

export function lighting(glb, params = {}) {
  const { samples = 4096, ao_rays = 32, mip = 64, explained_max = 0.5 } = params;
  let surface;
  try {
    surface = readSurface(glb, mip);
  } catch (error) {
    if (error instanceof Refused) return { blocked: error.message };
    throw error;
  }
  const { prims, triangles, maps } = surface;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) for (let i = 0; i < p.world.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], p.world[i]);
    hi[i % 3] = Math.max(hi[i % 3], p.world[i]);
  }
  const near = 1e-4 * Math.hypot(...sub(hi, lo));
  const occluded = occluder(prims);
  const random = mulberry32(seedOf(Buffer.from(glb)));
  const points = surfacePoints(triangles, samples, random).map(({ tri, w }) => {
    const { prim, v, p, uv } = tri;
    const bc = prim.baseColour;
    const map = maps.get(bc.texture);
    const at = mix(w, uv);
    const rgb = [0, 0, 0];
    for (const [k, weight] of taps(mip, mip, at[0], at[1], bc.wrapS, bc.wrapT)) for (let c = 0; c < 3; c++) rgb[c] += weight * map.texels[k * 3 + c];
    const face = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    const n = prim.worldNormals ? unit(mix(w, v.map((i) => [prim.worldNormals[i * 3], prim.worldNormals[i * 3 + 1], prim.worldNormals[i * 3 + 2]]))) : face;
    const out = dot(face, n) < 0 ? face.map((x) => -x) : face;
    const position = mix(w, p);
    const origin = position.map((x, k) => x + out[k] * near);
    const t = unit(cross(Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], n));
    const b = cross(n, t);
    let open = 0;
    for (let r = 0; r < ao_rays; r++) {
      const phi = 2 * Math.PI * random();
      const s = random();
      const [x, y, z] = [Math.sqrt(s) * Math.cos(phi), Math.sqrt(s) * Math.sin(phi), Math.sqrt(1 - s)];
      const d = [0, 1, 2].map((k) => x * t[k] + y * b[k] + z * n[k]);
      if (!occluded(origin, d, near)) open++;
    }
    return { position, uv: at, y: luminance(...rgb), lab: oklabOfLinear(...rgb), n, ao: ao_rays ? open / ao_rays : 1 };
  });
  const map = [...maps.values()].map((m) => m.name).join(', ');
  const mean = points.reduce((s, p) => s + p.y, 0) / points.length;
  const spread = Math.sqrt(points.reduce((s, p) => s + (p.y - mean) ** 2, 0) / points.length);
  const result = fit(points, process.env.DEEP_125_PLANT === 'lighting-ungrouped');
  const explained = spread < FLAT ? 0 : result.explained;
  const direction = result.direction;
  const best = points
    .map((p, i) => ({ position: p.position, uv: p.uv, luminance: p.y, fitted: result.fitted[i] }))
    .sort((a, b) => Math.abs(a.luminance - a.fitted) - Math.abs(b.luminance - b.fitted))
    .slice(0, KEPT);
  const found = explained > explained_max
    ? [`the base colour map ${map} has light painted in: the mesh's own occlusion and facing explain ${(explained * 100).toFixed(1)}% of its luminance (explained ${explained.toFixed(3)}, over ${explained_max}), lit from [${direction.map((x) => x.toFixed(3)).join(', ')}]; regenerate it with lighting removed, or keep the paint as an exception you approve`]
    : [];
  return {
    found,
    readings: { explained, direction_x: direction[0], direction_y: direction[1], direction_z: direction[2] },
    explained,
    direction,
    map,
    points: best,
  };
}
