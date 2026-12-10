import { Refused } from './gltf.mjs';
import { compact, glbOf, manifoldLibrary, namedParts, toManifold, weld } from './solid.mjs';

const MOST_PIECES = 4096;

function mix(h) {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
function seeded(seed) {
  const lo = Number(BigInt.asUintN(32, BigInt(seed)));
  const hi = Number(BigInt.asUintN(32, BigInt(seed) >> 32n));
  return (stream, index) => mix(mix(lo ^ mix(hi + 0x9e3779b9)) ^ mix(Math.imul(stream + 1, 0x27d4eb2f) ^ index)) / 4294967296;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const norm = (a) => scale(a, 1 / Math.hypot(...a));

function inside(welded, p) {
  const { points, triangles } = welded;
  const d = [0.5773502691896258, 0.5773502691896258, 0.5773502691896258 + 1e-7];
  let crossings = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = [points[triangles[t] * 3], points[triangles[t] * 3 + 1], points[triangles[t] * 3 + 2]];
    const b = [points[triangles[t + 1] * 3], points[triangles[t + 1] * 3 + 1], points[triangles[t + 1] * 3 + 2]];
    const c = [points[triangles[t + 2] * 3], points[triangles[t + 2] * 3 + 1], points[triangles[t + 2] * 3 + 2]];
    const e1 = sub(b, a);
    const e2 = sub(c, a);
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = dot(e1, h);
    if (Math.abs(det) < 1e-18) continue;
    const s = sub(p, a);
    const u = dot(s, h) / det;
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = dot(d, q) / det;
    if (v < 0 || u + v > 1) continue;
    if (dot(e2, q) / det > 0) crossings++;
  }
  return crossings % 2 === 1;
}

function sitesFor(params, welded, box, rand) {
  if (Array.isArray(params.sites)) return params.sites.map((p) => [...p]);
  const size = sub(box.max, box.min);
  const at = (u) => [box.min[0] + u[0] * size[0], box.min[1] + u[1] * size[1], box.min[2] + u[2] * size[2]];
  const sites = [];
  const centres = [];
  if (params.method === 'clustered') {
    const k = Math.max(1, Math.round(Math.sqrt(params.sites)));
    for (let i = 0, n = 0; centres.length < k && n < 100000; n++) { const p = at([rand(1, n * 3), rand(1, n * 3 + 1), rand(1, n * 3 + 2)]); if (inside(welded, p)) { centres.push(p); i++; } }
  }
  const spread = Math.max(...size) / (2 * Math.max(1, Math.sqrt(params.sites)));
  const centre = scale([box.min[0] + box.max[0], box.min[1] + box.max[1], box.min[2] + box.max[2]], 0.5);
  for (let n = 0; sites.length < params.sites && n < 200000; n++) {
    let p;
    if (params.method === 'clustered') {
      const c = centres[n % centres.length];
      p = [0, 1, 2].map((a) => c[a] + (rand(2, n * 3 + a) * 2 - 1) * spread);
    } else if (params.method === 'radial') {
      const axes = [0, 1, 2].sort((a, b) => size[b] - size[a]);
      const r = Math.pow(rand(3, n * 3), 1.6) * Math.max(size[axes[0]], size[axes[1]]) / 2;
      const th = rand(3, n * 3 + 1) * 2 * Math.PI;
      p = [...centre];
      p[axes[0]] += r * Math.cos(th);
      p[axes[1]] += r * Math.sin(th);
      p[axes[2]] = box.min[axes[2]] + rand(3, n * 3 + 2) * size[axes[2]];
    } else {
      p = at([rand(4, n * 3), rand(4, n * 3 + 1), rand(4, n * 3 + 2)]);
    }
    if (inside(welded, p) && !sites.some((s) => Math.hypot(...sub(s, p)) < 1e-6 * Math.max(...size))) sites.push(p);
  }
  if (sites.length < params.sites) throw new Refused(`only ${sites.length} of ${params.sites} sites fit inside the mesh`);
  return sites;
}

function cellsFor(params, wasm, sites, box, margin) {
  const lo = sub(box.min, [margin, margin, margin]);
  const span = sub([box.max[0] + margin, box.max[1] + margin, box.max[2] + margin], lo);
  const block = () => wasm.Manifold.cube(span, false).translate(lo);
  const far = (cell, s) => { const b = cell.boundingBox(); let r = 0; for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) r = Math.max(r, Math.hypot(x - s[0], y - s[1], z - s[2])); return r; };
  return sites.map((s, i) => {
    let cell = block();
    const order = sites.map((t, j) => [j, Math.hypot(...sub(t, s))]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    for (const [j, d] of order) {
      if (d / 2 > far(cell, s)) break;
      const n = norm(sub(s, sites[j]));
      cell = cell.trimByPlane(n, dot(n, scale([s[0] + sites[j][0], s[1] + sites[j][1], s[2] + sites[j][2]], 0.5)));
    }
    return cell;
  });
}

function slabCells(params, wasm, box, margin, rand) {
  const size = sub(box.max, box.min);
  const lo = sub(box.min, [margin, margin, margin]);
  const span = [size[0] + 2 * margin, size[1] + 2 * margin, size[2] + 2 * margin];
  const block = (min, max) => wasm.Manifold.cube(sub(max, min), false).translate(min);
  const cells = [];
  if (params.method === 'slice') {
    const axis = [0, 1, 2].sort((a, b) => size[b] - size[a])[0];
    for (let i = 0; i < params.sites; i++) {
      const min = [...lo];
      const max = [lo[0] + span[0], lo[1] + span[1], lo[2] + span[2]];
      if (i > 0) min[axis] = box.min[axis] + (size[axis] * i) / params.sites;
      if (i < params.sites - 1) max[axis] = box.min[axis] + (size[axis] * (i + 1)) / params.sites;
      cells.push(block(min, max));
    }
  } else {
    const [u, v, w] = [0, 1, 2].sort((a, b) => size[b] - size[a]);
    const up = 1;
    const along = u === up ? v : u;
    const aspect = size[along] / size[up];
    const rows = Math.max(1, Math.round(Math.sqrt(params.sites / Math.max(aspect / 2, 1e-9))));
    const across = Math.max(1, Math.round(params.sites / rows));
    const brick = size[along] / across;
    for (let r = 0; r < rows; r++) {
      const shift = r % 2 ? brick / 2 : 0;
      for (let c = -1; c < across; c++) {
        const min = [...lo];
        const max = [lo[0] + span[0], lo[1] + span[1], lo[2] + span[2]];
        min[along] = c < 0 ? lo[along] : box.min[along] + c * brick + shift;
        max[along] = c === across - 1 ? lo[along] + span[along] : box.min[along] + (c + 1) * brick + shift;
        if (c < 0 && !shift) continue;
        if (r > 0) min[up] = box.min[up] + (size[up] * r) / rows;
        if (r < rows - 1) max[up] = box.min[up] + (size[up] * (r + 1)) / rows;
        if (max[along] > min[along]) cells.push(block(min, max));
      }
    }
    void w;
    void rand;
  }
  return cells;
}

function noiseField(params, rand) {
  const { amplitude, frequency } = params.noise;
  const waves = Array.from({ length: 6 }, (_, k) => {
    const z = rand(5, k * 4) * 2 - 1;
    const th = rand(5, k * 4 + 1) * 2 * Math.PI;
    const d = [Math.sqrt(1 - z * z) * Math.cos(th), Math.sqrt(1 - z * z) * Math.sin(th), z];
    return { d, phase: rand(5, k * 4 + 2) * 2 * Math.PI, axis: k % 3 };
  });
  return (p) => {
    const out = [0, 0, 0];
    for (const w of waves) out[w.axis] += Math.sin(2 * Math.PI * frequency * dot(w.d, p) + w.phase) / 2;
    p[0] += amplitude * out[0];
    p[1] += amplitude * out[1];
    p[2] += amplitude * out[2];
  };
}

function supportHull(wasm, points, most) {
  const count = points.length / 3;
  const chosen = new Set();
  const n = most;
  for (let k = 0; k < n && chosen.size < most; k++) {
    const z = 1 - (2 * (k + 0.5)) / n;
    const r = Math.sqrt(1 - z * z);
    const th = k * Math.PI * (3 - Math.sqrt(5));
    const d = [r * Math.cos(th), r * Math.sin(th), z];
    let best = 0;
    let at = -Infinity;
    for (let i = 0; i < count; i++) {
      const s = d[0] * points[i * 3] + d[1] * points[i * 3 + 1] + d[2] * points[i * 3 + 2];
      if (s > at) { at = s; best = i; }
    }
    chosen.add(best);
  }
  const hull = wasm.Manifold.hull([...chosen].sort((a, b) => a - b).map((i) => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]));
  return hull;
}

function hullPoints(hull) {
  const m = hull.getMesh();
  return Array.from({ length: m.numVert }, (_, i) => [m.vertProperties[i * m.numProp], m.vertProperties[i * m.numProp + 1], m.vertProperties[i * m.numProp + 2]]);
}

function hullAxes(hull) {
  const m = hull.getMesh();
  const p = (v) => [m.vertProperties[v * m.numProp], m.vertProperties[v * m.numProp + 1], m.vertProperties[v * m.numProp + 2]];
  const axes = [];
  for (let t = 0; t < m.triVerts.length; t += 3) {
    const a = p(m.triVerts[t]);
    const e1 = sub(p(m.triVerts[t + 1]), a);
    const e2 = sub(p(m.triVerts[t + 2]), a);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n);
    if (l > 1e-15) axes.push(scale(n, 1 / l));
  }
  return axes;
}

function separate(a, b) {
  const pa = hullPoints(a);
  const pb = hullPoints(b);
  let best;
  for (const n of [...hullAxes(a), ...hullAxes(b)]) {
    const ra = pa.map((p) => dot(n, p));
    const rb = pb.map((p) => dot(n, p));
    const [amin, amax, bmin, bmax] = [Math.min(...ra), Math.max(...ra), Math.min(...rb), Math.max(...rb)];
    const forward = amax - bmin;
    const backward = bmax - amin;
    const depth = Math.min(forward, backward);
    if (!best || depth < best.depth) best = forward <= backward ? { depth, n, cut: (amax + bmin) / 2 } : { depth, n: scale(n, -1), cut: -(bmax + amin) / 2 };
  }
  return best;
}

export async function fracture(params, source) {
  const wasm = await manifoldLibrary();
  const parts = namedParts(source, 'the mesh');
  const welded = weld(parts, 1e-5);
  const solid = toManifold(wasm, welded, 'the mesh');
  const box = solid.boundingBox();
  const extent = Math.max(...sub(box.max, box.min));
  const rand = seeded(params.seed);
  if (Array.isArray(params.sites) && params.method !== 'voronoi') throw new Refused(`sites given as points name Voronoi cells, and the method ${params.method} takes a count of sites`);
  const count = Array.isArray(params.sites) ? params.sites.length : params.sites;
  const amplitude = params.noise?.amplitude ?? 0;
  const margin = extent * 0.05 + 4 * amplitude;
  let cells;
  if (params.method === 'slice' || params.method === 'brick') cells = slabCells(params, wasm, box, margin, rand);
  else if (params.method === 'planar') cells = null;
  else cells = cellsFor(params, wasm, sitesFor(params, welded, box, rand), box, margin);

  const warp = amplitude > 0 ? noiseField(params, rand) : null;
  const refine = warp ? Math.max(1 / (6 * params.noise.frequency), extent / 60) : 0;
  const shaped = (cell) => (warp ? cell.refineToLength(refine).warp(warp) : cell);

  let pieces = [];
  if (cells) {
    cells.forEach((cell, c) => {
      for (const piece of solid.intersect(shaped(cell)).decompose()) if (piece.volume() > 1e-12 * extent ** 3) pieces.push({ solid: piece, cell: c });
    });
  } else {
    pieces = [{ solid, cell: 0 }];
    for (let k = 0; k < count; k++) {
      const z = rand(6, k * 4) * 2 - 1;
      const th = rand(6, k * 4 + 1) * 2 * Math.PI;
      const n = [Math.sqrt(1 - z * z) * Math.cos(th), Math.sqrt(1 - z * z) * Math.sin(th), z];
      const through = [0, 1, 2].map((a) => box.min[a] + rand(6, k * 4 + 2 + (a ? 1 : 0)) * (box.max[a] - box.min[a]));
      pieces = pieces.flatMap((p) => {
        const [front, back] = p.solid.splitByPlane(n, dot(n, through));
        return [front, back].flatMap((h) => h.decompose()).filter((h) => h.volume() > 1e-12 * extent ** 3).map((h) => ({ solid: h, cell: 0 }));
      });
      if (pieces.length > MOST_PIECES) throw new Refused(`the fracture makes more than ${MOST_PIECES} pieces`);
    }
  }
  for (let level = 2; level <= (params.levels ?? 1); level++) {
    const each = Math.max(2, Math.round(count / 4 ** (level - 1)));
    pieces = pieces.flatMap((p, i) => {
      const pw = weld([{ positions: Float64Array.from(p.solid.getMesh().vertProperties), indices: p.solid.getMesh().triVerts }], 1e-7);
      const sub_ = seeded(BigInt.asUintN(64, BigInt(params.seed) * 31n + BigInt(level * 100003 + i)));
      const pbox = p.solid.boundingBox();
      let found;
      try { found = sitesFor({ ...params, sites: each, method: 'voronoi' }, pw, pbox, sub_); } catch { return [p]; }
      return cellsFor(params, wasm, found, pbox, margin).flatMap((cell) => p.solid.intersect(shaped(cell)).decompose()).filter((h) => h.volume() > 1e-12 * extent ** 3).map((h) => ({ solid: h, cell: p.cell }));
    });
    if (pieces.length > MOST_PIECES) throw new Refused(`the fracture makes more than ${MOST_PIECES} pieces`);
  }
  if (pieces.length > MOST_PIECES) throw new Refused(`the fracture makes more than ${MOST_PIECES} pieces`);

  const touch = Math.max(1e-6, extent * 1e-5) + amplitude * 0.05;
  const boxes = pieces.map((p) => p.solid.boundingBox());
  const near = (a, b) => [0, 1, 2].every((k) => boxes[a].min[k] <= boxes[b].max[k] + touch && boxes[b].min[k] <= boxes[a].max[k] + touch);
  const bondsOf = () => {
    const out = [];
    for (let a = 0; a < pieces.length; a++) for (let b = a + 1; b < pieces.length; b++) if (near(a, b) && pieces[a].solid.minGap(pieces[b].solid, touch) <= touch) out.push([a, b]);
    return out;
  };
  let bonds = bondsOf();
  if (params.min_volume > 0) {
    const small = pieces.map((p, i) => [i, p.solid.volume()]).filter(([, v]) => v < params.min_volume).sort((x, y) => x[1] - y[1] || x[0] - y[0]);
    const into = new Map();
    for (const [i] of small) {
      const root = (k) => (into.has(k) ? root(into.get(k)) : k);
      const neighbour = bonds.filter(([a, b]) => a === i || b === i).map(([a, b]) => root(a === i ? b : a)).filter((k) => k !== i).sort((x, y) => pieces[y].solid.volume() - pieces[x].solid.volume() || x - y)[0];
      if (neighbour === undefined) continue;
      pieces[neighbour] = { ...pieces[neighbour], solid: pieces[neighbour].solid.add(pieces[i].solid) };
      into.set(i, neighbour);
    }
    pieces = pieces.filter((_, i) => !into.has(i));
    boxes.splice(0, boxes.length, ...pieces.map((p) => p.solid.boundingBox()));
    bonds = bondsOf();
  }

  const most = params.hulls?.max_points ?? 64;
  const hulls = pieces.map((p) => supportHull(wasm, p.solid.getMesh().vertProperties, most));
  for (const [a, b] of bonds) {
    const s = separate(hulls[a], hulls[b]);
    if (!s || s.depth <= 0) continue;
    hulls[a] = supportHull(wasm, hulls[a].trimByPlane(scale(s.n, -1), -s.cut).getMesh().vertProperties, most);
    hulls[b] = supportHull(wasm, hulls[b].trimByPlane(s.n, s.cut).getMesh().vertProperties, most);
  }

  const outer = parts[0].material ?? { name: 'outer' };
  const inner = params.inner_material ? { name: String(params.inner_material) } : outer;
  const names = pieces.map((_, i) => `piece_${String(i).padStart(4, '0')}`);
  const nodes = pieces.map((p, i) => {
    const m = p.solid.getMesh();
    const positions = Float64Array.from({ length: m.numVert * 3 }, (_, k) => m.vertProperties[Math.floor(k / 3) * m.numProp + (k % 3)]);
    const cut = (t) => m.runOriginalID[runOf(m, t)] !== solid.originalID();
    return {
      name: names[i],
      primitives: [{ ...compact(positions, m.triVerts, (t) => !cut(t)), material: outer }, { ...compact(positions, m.triVerts, cut), material: inner }].filter((q) => q.indices.length),
    };
  });
  return {
    pieces: names.map((name, i) => ({ name, cell: pieces[i].cell, hull: hullPoints(hulls[i]) })),
    bonds: bonds.map(([a, b]) => ({ a: names[a], b: names[b] })),
    glb: glbOf(nodes, 'deep-fracture@1.0.0'),
  };
}

function runOf(m, t) {
  let r = 0;
  while (r + 1 < m.runIndex.length && m.runIndex[r + 1] <= t * 3) r++;
  return r;
}
