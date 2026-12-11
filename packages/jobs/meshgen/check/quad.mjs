import { Refused, placed, readGlb, weld } from './glb.mjs';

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
const degrees = (x) => (x * 180) / Math.PI;
const cosine = (a, b, l) => Math.min(1, Math.max(-1, dot(a, b) / l));
const angle = (a, b, l) => (l === 0 ? 180 : degrees(Math.acos(cosine(a, b, l))));

function quadCorner(f, g, e) {
  const apex = (x) => {
    const k = [0, 1, 2].find((k) => x.v[k] !== e[0] && x.v[k] !== e[1]);
    return k === undefined ? undefined : x.p[k];
  };
  const corner = (x, v) => {
    const k = [0, 1, 2].find((k) => x.v[k] === v);
    return k === undefined ? undefined : x.p[k];
  };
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
  const cosines = [0, 1, 2, 3].map((k) => {
    const l = side[(k + 3) % 4] * side[k];
    return l !== 0 ? cosine(sub(ring[(k + 3) % 4], ring[k]), sub(ring[(k + 1) % 4], ring[k]), l) : null;
  });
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

function ratioOf(positions, indices) {
  const points = Array.from({ length: positions.length / 3 }, (_, i) => at(positions, i));
  const welded = weld(points, WELD);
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
  for (const [, f, g] of candidates) {
    if (!taken[f] && !taken[g]) {
      taken[f] = 1;
      taken[g] = 1;
      pairs++;
    }
  }
  return faces.length ? (2 * pairs) / faces.length : 0;
}

export function quadRatio(glb, params = {}) {
  const { quad_min = 0.85 } = params;
  const positions = [];
  const indices = [];
  try {
    for (const prim of placed(readGlb(glb))) {
      const base = positions.length / 3;
      for (const c of prim.world) positions.push(c);
      for (const v of prim.triangles) indices.push(base + v);
    }
  } catch (error) {
    if (error instanceof Refused) return { blocked: error.message };
    throw error;
  }
  const ratio = ratioOf(positions, indices);
  const found = ratio < quad_min ? [`the mesh's quad_ratio is ${ratio.toFixed(2)}, under quad_min ${quad_min}: remesh it with mode: quad before it is rigged`] : [];
  return { ratio, found, readings: { quad_ratio: ratio } };
}
