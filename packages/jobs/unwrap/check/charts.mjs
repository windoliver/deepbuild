import { flatten, itemsOf, primitivesOf, readGlb } from './glb.mjs';

const ATTRIBUTES = ['positions', 'normals', 'uv0', 'joints', 'weights'];
const STRETCH_BOUND = 0.25;
const DENSITY_TOLERANCE = 0.1;
const EDGE = 1e-9;

const read = (bytes, what) => {
  try { return JSON.parse(Buffer.from(bytes).toString('utf8')); } catch (e) { throw Error(`the ${what} isn't JSON: ${e.message}`); }
};

function placedMesh(bytes, what) {
  const glb = readGlb(bytes);
  const items = itemsOf(glb.json);
  if (!items.length) throw Error(`the ${what} places no mesh`);
  return { glb, items };
}

export function readInput(bytes) {
  const { glb, items } = placedMesh(bytes, 'input mesh');
  return { ...flatten(primitivesOf(glb, items[0].mesh)), items };
}

export function readOutput(bytes, input) {
  const { glb, items } = placedMesh(bytes, 'output mesh');
  const parts = [];
  const within = [];
  for (const item of items) primitivesOf(glb, item.mesh).forEach((p, q) => { parts.push(p); within.push(q); });
  const out = flatten(parts);
  const source = (out.source ?? []).map(([s], v) => input.offsets[within[out.primitive[v]]] + s);
  return { ...out, items, source };
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossed = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const signed = ([a, b, c]) => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
const fixed = (n) => (Number.isFinite(n) ? n.toFixed(2) : String(n));

function world(positions, m) {
  return positions.map(([x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]);
}

function sameBits(a, b) {
  return a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i])));
}

export function clip(subject, [a, b, c]) {
  const turn = signed([a, b, c]) >= 0 ? 1 : -1;
  let poly = subject;
  for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    const side = (r) => turn * ((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const out = [];
    for (let i = 0; i < poly.length; i += 1) {
      const [r, s] = [poly[i], poly[(i + 1) % poly.length]];
      const [dr, ds] = [side(r), side(s)];
      if (dr >= 0) out.push(r);
      if ((dr >= 0) !== (ds >= 0)) {
        const t = dr / (dr - ds);
        out.push([r[0] + t * (s[0] - r[0]), r[1] + t * (s[1] - r[1])]);
      }
    }
    poly = out;
    if (poly.length < 3) return 0;
  }
  let area = 0;
  for (let i = 1; i < poly.length - 1; i += 1) area += signed([poly[0], poly[i], poly[i + 1]]);
  return Math.abs(area);
}

function segmentDistance(p, q, r, s) {
  const d1 = [q[0] - p[0], q[1] - p[1]], d2 = [s[0] - r[0], s[1] - r[1]], w = [p[0] - r[0], p[1] - r[1]];
  const a = d1[0] * d1[0] + d1[1] * d1[1], e = d2[0] * d2[0] + d2[1] * d2[1], f = d2[0] * w[0] + d2[1] * w[1];
  const clamp = (x) => Math.min(1, Math.max(0, x));
  let t, u;
  if (a <= EDGE && e <= EDGE) { t = 0; u = 0; }
  else if (a <= EDGE) { t = 0; u = clamp(f / e); }
  else {
    const c = d1[0] * w[0] + d1[1] * w[1];
    if (e <= EDGE) { u = 0; t = clamp(-c / a); }
    else {
      const b = d1[0] * d2[0] + d1[1] * d2[1], den = a * e - b * b;
      t = den > 0 ? clamp((b * f - c * e) / den) : 0;
      u = (b * t + f) / e;
      if (u < 0) { u = 0; t = clamp(-c / a); } else if (u > 1) { u = 1; t = clamp((b - c) / a); }
    }
  }
  return Math.hypot(p[0] + d1[0] * t - (r[0] + d2[0] * u), p[1] + d1[1] * t - (r[1] + d2[1] * u));
}

function inside(pt, tri) {
  const s = Math.sign(signed(tri));
  return [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]].every(([a, b]) => s * signed([a, b, pt]) >= 0);
}

export function triangleDistance(t1, t2) {
  if (t1.some((p) => inside(p, t2)) || t2.some((p) => inside(p, t1))) return 0;
  let best = Infinity;
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) best = Math.min(best, segmentDistance(t1[i], t1[(i + 1) % 3], t2[j], t2[(j + 1) % 3]));
  return best;
}

function boxOf(tris) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of tris) for (const [x, y] of t) {
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  return box;
}

function nearPairs(boxes, owner, gap) {
  const live = boxes.flatMap((b, k) => (owner[k] < 0 ? [] : [k]));
  const spread = live.reduce((s, k) => s + Math.max(boxes[k][2] - boxes[k][0], boxes[k][3] - boxes[k][1]), 0) / Math.max(live.length, 1);
  const all = boxOf(live.map((k) => [[boxes[k][0], boxes[k][1]], [boxes[k][2], boxes[k][3]]]));
  const size = Math.max(spread * 2, gap * 2, (all[2] - all[0]) / 512, (all[3] - all[1]) / 512, EDGE);
  const cell = (v) => Math.floor(v / size);
  const cells = new Map();
  for (const k of live) {
    const b = boxes[k];
    for (let x = cell(b[0] - gap); x <= cell(b[2] + gap); x += 1) for (let y = cell(b[1] - gap); y <= cell(b[3] + gap); y += 1) {
      const key = `${x} ${y}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(k);
    }
  }
  const pairs = [];
  for (const [key, list] of cells) {
    const [x, y] = key.split(' ').map(Number);
    for (let a = 0; a < list.length; a += 1) for (let b = a + 1; b < list.length; b += 1) {
      const [i, j] = [list[a], list[b]];
      if (owner[i] === owner[j] || !near(boxes[i], boxes[j], gap)) continue;
      const first = [Math.max(cell(boxes[i][0] - gap), cell(boxes[j][0] - gap)), Math.max(cell(boxes[i][1] - gap), cell(boxes[j][1] - gap))];
      if (first[0] === x && first[1] === y) pairs.push(owner[i] < owner[j] ? [i, j] : [j, i]);
    }
  }
  return pairs;
}
const near = (a, b, gap) => a[0] - gap <= b[2] && b[0] - gap <= a[2] && a[1] - gap <= b[3] && b[1] - gap <= a[3];

export function chartsOf(faces, live) {
  const parent = faces.map((_, i) => i);
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const owner = new Map();
  faces.forEach((f, i) => {
    if (!live[i]) return;
    for (const v of f) {
      if (!owner.has(v)) { owner.set(v, i); continue; }
      const [a, b] = [root(i), root(owner.get(v))];
      parent[Math.max(a, b)] = Math.min(a, b);
    }
  });
  const number = new Map();
  return faces.map((_, i) => {
    if (!live[i]) return -1;
    const r = root(i);
    if (!number.has(r)) number.set(r, number.size);
    return number.get(r);
  });
}

function seamJoined(faces, live, part, ends) {
  const parent = [];
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  part.forEach((p) => { if (p >= 0) parent[p] = p; });
  const met = new Map();
  faces.forEach((f, k) => {
    if (!live[k]) return;
    for (let e = 0; e < 3; e += 1) {
      const key = ends(k, f[e], f[(e + 1) % 3]);
      if (!met.has(key)) { met.set(key, part[k]); continue; }
      const [a, b] = [root(part[k]), root(met.get(key))];
      parent[Math.max(a, b)] = Math.min(a, b);
    }
  });
  const number = new Map();
  return part.map((p) => {
    if (p < 0) return -1;
    const r = root(p);
    if (!number.has(r)) number.set(r, number.size);
    return number.get(r);
  });
}

function percentile(rows, q) {
  const sorted = [...rows].sort((a, b) => a[0] - b[0]);
  const total = sorted.reduce((s, r) => s + r[1], 0);
  let seen = 0;
  for (const [value, weight] of sorted) {
    seen += weight;
    if (seen >= q * total) return value;
  }
  return sorted.at(-1)?.[0] ?? 0;
}

export function checkCharts(params, input, outputs) {
  const found = [];
  const mesh = readInput(input);
  const out = readOutput(outputs.mesh, mesh);
  const receipt = read(outputs.receipt, 'receipt');
  const { items } = mesh;
  const F = mesh.faces.length;
  const faces = Array.isArray(out.faces) ? out.faces : [];
  const { source } = out;
  const uv = Array.isArray(out.uv1) ? out.uv1 : [];
  if (JSON.stringify(out.items.map((i) => i.id)) !== JSON.stringify(items.map((i) => i.id))) found.push(`the output's items ${JSON.stringify(out.items.map((i) => i.id))} aren't the input's ${JSON.stringify(items.map((i) => i.id))}`);
  if (faces.length !== F * items.length) return [...found, `the output has ${faces.length} faces where the input has ${F} faces × ${items.length} items`];
  const wrongFace = faces.findIndex((f, k) => !Array.isArray(f) || f.length !== 3 || f.some((v, c) => !Number.isSafeInteger(v) || source[v] !== mesh.faces[k % F][c] || !Array.isArray(uv[v])));
  if (wrongFace >= 0) return [...found, `face ${wrongFace % F} of item ${items[Math.floor(wrongFace / F)].id} isn't the input's face ${wrongFace % F}`];
  for (const name of ATTRIBUTES) {
    if (!mesh[name]) continue;
    const values = out[name] ?? [];
    const v = source.findIndex((s, i) => !sameBits(values[i], mesh[name][s]));
    if (v >= 0) found.push(`vertex ${v} (split from ${source[v]}) doesn't carry its source's ${name} bit for bit`);
  }
  const worlds = items.map((i) => world(mesh.positions, i.matrix));
  const area = faces.map((f, k) => {
    const w = worlds[Math.floor(k / F)];
    const [a, b, c] = mesh.faces[k % F].map((i) => w[i]);
    return norm(crossed(minus(b, a), minus(c, a))) / 2;
  });
  const live = area.map(() => true);
  const zero = new Set();
  for (let item = 0; item < items.length; item += 1) {
    const own = area.slice(item * F, (item + 1) * F);
    const total = own.reduce((s, a) => s + a, 0);
    own.forEach((a, f) => { if (a <= total * 1e-12) { zero.add(f); live[item * F + f] = false; } });
  }
  const zeros = [...zero].sort((a, b) => a - b);
  const listed = Array.isArray(receipt.excluded) ? [...receipt.excluded].sort((a, b) => a - b) : receipt.excluded;
  if (JSON.stringify(listed) !== JSON.stringify(zeros)) found.push(`the receipt excludes ${JSON.stringify(listed)} where the zero-area faces are ${JSON.stringify(zeros)}`);
  const res = params.resolution;
  const tri = faces.map((f) => f.map((v) => [uv[v][0] * res, uv[v][1] * res]));
  const part = chartsOf(faces, live);
  const end = (v) => JSON.stringify([mesh.positions[source[v]], uv[v]]);
  const chart = seamJoined(faces, live, part, (k, v, w) => `${Math.floor(k / F)} ${mesh.primitive[source[v]]} ${[end(v), end(w)].sort().join(' ')}`);
  const n = chart.reduce((most, c) => Math.max(most, c + 1), 0);
  const charts = Array.from({ length: n }, () => ({ faces: [], uvArea: 0, worldArea: 0 }));
  chart.forEach((c, k) => {
    if (c < 0) return;
    const s = signed(tri[k]);
    const ch = charts[c];
    ch.item ??= items[Math.floor(k / F)].id;
    ch.faces.push(k);
    ch.uvArea += Math.abs(s);
    ch.worldArea += area[k];
  });
  const name = (c) => `chart ${c} (item ${charts[c].item})`;
  charts.forEach((ch, c) => {
    for (const k of ch.faces) if (signed(tri[k]) < 0) found.push(`${name(c)}: face ${k % F} is flipped`);
    const ratio = ch.uvArea / ch.worldArea;
    const stretch = percentile(ch.faces.map((k) => {
      const s = Math.abs(signed(tri[k])) / area[k] / ratio;
      return [s > 0 ? Math.max(s, 1 / s) - 1 : Infinity, area[k]];
    }), 0.99);
    if (!(stretch <= STRETCH_BOUND)) found.push(`${name(c)}: area stretch at the 99th percentile is ${fixed(stretch)}, past ${STRETCH_BOUND}`);
    const density = Math.sqrt(ratio);
    if (!(Math.abs(density - params.texel_density) <= DENSITY_TOLERANCE * params.texel_density)) found.push(`${name(c)}: texel density ${fixed(density)} px/m is more than 10% off ${params.texel_density} px/m`);
  });
  const padding = params.padding;
  const met = new Map();
  for (const [i, j] of nearPairs(tri.map((t) => boxOf([t])), part, padding)) {
    const [a, b] = [chart[i], chart[j]].sort((x, y) => x - y);
    const pair = met.get(`${a} ${b}`) ?? { a, b, overlap: 0, gap: Infinity };
    pair.overlap += clip(tri[i], tri[j]);
    if (a !== b) pair.gap = Math.min(pair.gap, triangleDistance(tri[i], tri[j]));
    met.set(`${a} ${b}`, pair);
  }
  for (const { a, b, overlap, gap } of [...met.values()].sort((x, y) => x.a - y.a || x.b - y.b)) {
    if (overlap > 1e-6) found.push(a === b ? `${name(a)} overlaps itself` : `${name(a)} and ${name(b)} overlap`);
    else if (gap < padding - 1e-6) found.push(`${name(a)} and ${name(b)} lie ${fixed(gap)} px apart at ${res} px, under the padding of ${padding} px`);
  }
  let used = false, lo = Infinity, hi = -Infinity;
  faces.forEach((f, k) => {
    if (!live[k]) return;
    used = true;
    for (const v of f) for (const x of uv[v]) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  });
  if (used && (lo < -EDGE || hi > 1 + EDGE)) {
    const extent = (hi - Math.min(0, lo)) * res;
    found.push(`the charts don't fit ${res} px: the smallest resolution that fits is ${Math.ceil(extent - 1e-6)} px`);
  }
  return found;
}
