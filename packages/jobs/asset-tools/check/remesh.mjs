import { readGlb, triangles as meshOf } from '../mesh/gltf.mjs';

const SPACING = 1 / 128;
const MAX_STEPS = 48;
const WELD = 0.00001;
const NORMAL_MAX = 30;
const CORNER_MAX = 30;
const CLEAR = 1e-9;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(dot(a, a));
const at = (positions, i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];

function distance2(p, [a, b, c]) {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  const to = (q) => dot(sub(p, q), sub(p, q));
  const lerp = (o, d, t) => [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
  if (d1 <= 0 && d2 <= 0) return to(a);
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return to(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return to(lerp(a, ab, d1 / (d1 - d3)));
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return to(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return to(lerp(a, ac, d2 / (d2 - d6)));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return to(lerp(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))));
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return to([a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]);
}

function tree(tris) {
  const n = tris.length;
  const lo = tris.map((t) => [0, 1, 2].map((k) => Math.min(t[0][k], t[1][k], t[2][k])));
  const hi = tris.map((t) => [0, 1, 2].map((k) => Math.max(t[0][k], t[1][k], t[2][k])));
  const order = Array.from({ length: n }, (_, i) => i);
  const nodes = [];
  const build = (s, e) => {
    const box = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = s; i < e; i++) for (let k = 0; k < 3; k++) { box[0][k] = Math.min(box[0][k], lo[order[i]][k]); box[1][k] = Math.max(box[1][k], hi[order[i]][k]); }
    const id = nodes.length;
    nodes.push({ box, s, e, l: -1, r: -1 });
    if (e - s > 4) {
      const ext = sub(box[1], box[0]);
      const axis = ext[0] >= ext[1] && ext[0] >= ext[2] ? 0 : ext[1] >= ext[2] ? 1 : 2;
      const mid = (i) => lo[i][axis] + hi[i][axis];
      const part = order.slice(s, e).sort((x, y) => mid(x) - mid(y) || x - y);
      order.splice(s, e - s, ...part);
      const m = (s + e) >> 1;
      nodes[id].l = build(s, m);
      nodes[id].r = build(m, e);
    }
    return id;
  };
  if (n) build(0, n);
  const boxDistance2 = ([l, h], p) => { let d = 0; for (let k = 0; k < 3; k++) { const x = p[k] < l[k] ? l[k] - p[k] : p[k] > h[k] ? p[k] - h[k] : 0; d += x * x; } return d; };
  return (p) => {
    let best = Infinity;
    if (!n) return best;
    const stack = [0];
    while (stack.length) {
      const node = nodes[stack.pop()];
      if (boxDistance2(node.box, p) > best) continue;
      if (node.l < 0) {
        for (let i = node.s; i < node.e; i++) best = Math.min(best, distance2(p, tris[order[i]]));
      } else if (boxDistance2(nodes[node.l].box, p) <= boxDistance2(nodes[node.r].box, p)) {
        stack.push(node.r, node.l);
      } else {
        stack.push(node.l, node.r);
      }
    }
    return best;
  };
}

function triangles({ positions, indices }) {
  const out = [];
  for (let t = 0; t < indices.length; t += 3) out.push([at(positions, indices[t]), at(positions, indices[t + 1]), at(positions, indices[t + 2])]);
  return out;
}

function samples([a, b, c], spacing) {
  const longest = Math.max(len(sub(b, a)), len(sub(c, b)), len(sub(a, c)));
  const steps = spacing > 0 ? Math.ceil(longest / spacing) : 3;
  const n = Math.ceil(Math.min(MAX_STEPS, Math.max(3, steps)) / 3) * 3;
  const out = [];
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n - i; j++) {
      const u = i / n;
      const v = j / n;
      const w = 1 - u - v;
      out.push([a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v]);
    }
  }
  return out;
}

function largestWay(from, to, spacing) {
  const nearest = tree(to);
  let largest = 0;
  for (const t of from) for (const p of samples(t, spacing)) { const d = Math.sqrt(nearest(p)); if (Number.isFinite(d) && d > largest) largest = d; }
  return largest;
}

function measure(source, output) {
  const a = triangles(source);
  const b = triangles(output);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const t of [...a, ...b]) for (const v of t) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
  const spacing = Number.isFinite(lo[0]) ? len(sub(hi, lo)) * SPACING : 0;
  const largest_m = Math.max(largestWay(b, a, spacing), largestWay(a, b, spacing));
  const slo = [Infinity, Infinity, Infinity];
  const shi = [-Infinity, -Infinity, -Infinity];
  for (const t of a) for (const v of t) for (let k = 0; k < 3; k++) { slo[k] = Math.min(slo[k], v[k]); shi[k] = Math.max(shi[k], v[k]); }
  const diagonal = len(sub(shi, slo));
  return { error: diagonal > 0 ? largest_m / diagonal : largest_m, largest_m, diagonal };
}

function weld(points) {
  const parent = points.map((_, i) => i);
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const cell = (p) => p.map((c) => Math.floor(c / WELD));
  const grid = new Map();
  points.forEach((p, i) => {
    const c = cell(p);
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      for (const j of grid.get(`${c[0] + x},${c[1] + y},${c[2] + z}`) ?? []) {
        if (len(sub(p, points[j])) <= WELD) { const a = root(i); const b = root(j); parent[Math.max(a, b)] = Math.min(a, b); }
      }
    }
    const key = c.join(',');
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });
  const number = new Map();
  return points.map((_, i) => { const r = root(i); if (!number.has(r)) number.set(r, number.size); return number.get(r); });
}

const degrees = (x) => (x * 180) / Math.PI;
const cosine = (a, b, l) => Math.min(1, Math.max(-1, dot(a, b) / l));
const angle = (a, b, l) => (l === 0 ? 180 : degrees(Math.acos(cosine(a, b, l))));

function quadCorner(f, g, e) {
  const apex = (x) => { const k = [0, 1, 2].find((k) => x.v[k] !== e[0] && x.v[k] !== e[1]); return k === undefined ? undefined : x.p[k]; };
  const corner = (x, v) => { const k = [0, 1, 2].find((k) => x.v[k] === v); return k === undefined ? undefined : x.p[k]; };
  const c = apex(f);
  const d = apex(g);
  const a = corner(f, e[0]);
  const b = corner(f, e[1]);
  if (!c || !d || !a || !b) return undefined;
  const ring = [a, c, b, d];
  const normal = add(f.area2, g.area2);
  let sign = 0;
  for (let k = 0; k < 4; k++) {
    const turn = dot(cross(sub(ring[k], ring[(k + 3) % 4]), sub(ring[(k + 1) % 4], ring[k])), normal);
    if (turn === 0 || (sign !== 0 && Math.sign(turn) !== sign)) return undefined;
    sign = Math.sign(turn);
  }
  const side = [0, 1, 2, 3].map((k) => len(sub(ring[(k + 1) % 4], ring[k])));
  const cosines = [0, 1, 2, 3].map((k) => { const l = side[(k + 3) % 4] * side[k]; return l !== 0 ? cosine(sub(ring[(k + 3) % 4], ring[k]), sub(ring[(k + 1) % 4], ring[k]), l) : null; });
  const top = cosines.reduce((m, x) => (x === null ? m : Math.max(m, Math.abs(x))), 0);
  let worst = 0;
  for (const x of cosines) {
    let a2;
    if (x === null) a2 = 180;
    else if (Math.abs(x) >= top - CLEAR) a2 = degrees(Math.acos(x));
    else continue;
    worst = Math.max(worst, Math.abs(a2 - 90));
  }
  return worst;
}

function quadRatio(positions, indices) {
  const points = Array.from({ length: positions.length / 3 }, (_, i) => at(positions, i));
  const welded = weld(points);
  const faces = [];
  for (let t = 0; t < indices.length; t += 3) {
    const i = [indices[t], indices[t + 1], indices[t + 2]];
    const p = i.map((v) => points[v]);
    const area2 = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    faces.push({ v: i.map((v) => welded[v]), p, area2, size: len(area2) });
  }
  const edges = new Map();
  faces.forEach((f, n) => {
    if (f.v[0] === f.v[1] || f.v[1] === f.v[2] || f.v[0] === f.v[2]) return;
    for (let k = 0; k < 3; k++) {
      const a = Math.min(f.v[k], f.v[(k + 1) % 3]);
      const b = Math.max(f.v[k], f.v[(k + 1) % 3]);
      const key = `${a},${b}`;
      if (!edges.has(key)) edges.set(key, { e: [a, b], fs: [] });
      edges.get(key).fs.push(n);
    }
  });
  const within = Math.cos((NORMAL_MAX * Math.PI) / 180) + CLEAR;
  const candidates = [];
  for (const { e, fs } of edges.values()) {
    if (fs.length !== 2) continue;
    const f = Math.min(fs[0], fs[1]);
    const g = Math.max(fs[0], fs[1]);
    const l = faces[f].size * faces[g].size;
    const close = l !== 0 && cosine(faces[f].area2, faces[g].area2, l) >= within;
    if (!close && angle(faces[f].area2, faces[g].area2, l) > NORMAL_MAX) continue;
    const worst = quadCorner(faces[f], faces[g], e);
    if (worst !== undefined && worst <= CORNER_MAX) candidates.push([worst, f, g]);
  }
  candidates.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  const taken = new Uint8Array(faces.length);
  let pairs = 0;
  for (const [, f, g] of candidates) if (!taken[f] && !taken[g]) { taken[f] = 1; taken[g] = 1; pairs++; }
  return faces.length ? (2 * pairs) / faces.length : 0;
}

export function remeshError(params, source, output) {
  const { error } = measure(meshOf(readGlb(source)), meshOf(readGlb(output)));
  return { found: error > params.max_error ? [`the measured error ${error.toPrecision(4)} of the source's bounding diagonal passes max_error ${params.max_error}`] : [], readings: { error } };
}

export function remeshQuads(params, output) {
  if (params.mode !== 'quad') return { found: [], readings: {} };
  const { positions, indices } = meshOf(readGlb(output));
  const ratio = quadRatio(positions, indices);
  return { found: ratio < 0.95 ? [`the output's quad_ratio is ${ratio.toFixed(4)}, under 0.95 for mode quad`] : [], readings: { quad_ratio: ratio } };
}

function slotsOf(value, path = '') {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, v]) => (/Texture$/.test(key) && Number.isInteger(v?.index) ? [[`${path}${key}`, v.index]] : slotsOf(v, `${path}${key}.`)));
}

export function texturesHeld(kind, name, output) {
  const { json } = readGlb(output);
  const found = [];
  (json.materials ?? []).forEach((m, i) => {
    for (const [slot, t] of slotsOf(m)) {
      const say = (rest) => found.push(`${kind}'s output ${name}: the material ${i}${m.name ? ` (${m.name})` : ''}'s ${slot} names texture ${t}, ${rest}`);
      const texture = json.textures?.[t];
      if (!texture) { say('which the file doesn\'t hold'); continue; }
      if (texture.sampler !== undefined && !json.samplers?.[texture.sampler]) say(`whose sampler ${texture.sampler} the file doesn't hold`);
      if (texture.source === undefined) continue;
      const image = json.images?.[texture.source];
      if (!image) say(`whose image ${texture.source} the file doesn't hold`);
      else if (image.bufferView !== undefined && !json.bufferViews?.[image.bufferView]) say(`whose image ${texture.source} reads buffer view ${image.bufferView}, which the file doesn't hold`);
    }
  });
  return found;
}
