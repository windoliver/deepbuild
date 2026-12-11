import { deltaEOK, linearOf, mulberry32, oklabOfLinear, parseHex, seedOf } from './colour.mjs';
import { Refused, imageBytes, mix, placed, primitives, readGlb, surfacePoints, texturedTriangles, weld } from './glb.mjs';
import { decodeImage, nearest, taps } from './image.mjs';

const WELD = 1e-5;
const SAME_UV = 1e-6;
const FACES_NAMED = 16;

const percent = (share) => `${(share * 100).toFixed(2)}%`;

function readMaps(glb, list) {
  const maps = new Map();
  for (const bc of list) {
    if (maps.has(bc.texture)) continue;
    try {
      maps.set(bc.texture, { ...decodeImage(imageBytes(glb, bc.image)), name: bc.name });
    } catch (error) {
      throw new Refused(`the base colour map ${bc.name} can't be sampled: ${error.message}`);
    }
  }
  return maps;
}

function blockedOr(run) {
  try {
    return run();
  } catch (error) {
    if (error instanceof Refused) return { blocked: error.message };
    throw error;
  }
}

export function coverage(glb, params = {}) {
  const { fill = '#808080', samples = 4096, max_share = 0.005 } = params;
  return blockedOr(() => {
    const file = readGlb(glb);
    const triangles = texturedTriangles(file, placed(file));
    const maps = readMaps(file, triangles.map((t) => t.prim.baseColour));
    const [fr, fg, fb] = parseHex(fill);
    const alphaOnly = process.env.DEEP_125_PLANT === 'coverage-alpha-only';
    const random = mulberry32(seedOf(Buffer.from(glb)));
    const missed = new Map();
    let misses = 0;
    for (const { tri, w } of surfacePoints(triangles, samples, random)) {
      const bc = tri.prim.baseColour;
      const map = maps.get(bc.texture);
      const [u, v] = mix(w, tri.uv);
      const at = nearest(map.width, map.height, u, v, bc.wrapS, bc.wrapT) * 4;
      const [r, g, b, a] = map.data.subarray(at, at + 4);
      const atFill = Math.abs(r - fr) <= 1 && Math.abs(g - fg) <= 1 && Math.abs(b - fb) <= 1;
      if (a === 0 || (!alphaOnly && atFill)) {
        misses++;
        missed.set(tri.face, (missed.get(tri.face) ?? 0) + 1);
      }
    }
    const share = samples ? misses / samples : 0;
    const faces = [...missed].sort((x, y) => y[1] - x[1]).slice(0, FACES_NAMED).map(([face]) => face);
    const names = [...new Set(triangles.map((t) => maps.get(t.prim.baseColour.texture).name))].join(', ');
    const found = share > max_share
      ? [`${percent(share)} of the surface reads the base colour map ${names} unwritten (alpha 0) or at the fill colour ${fill}, over ${percent(max_share)}, on faces ${faces.join(', ')}`]
      : [];
    return { found, readings: { share } };
  });
}

function oklabAt(map, u, v, wrapS, wrapT) {
  const rgb = [0, 0, 0];
  for (const [k, weight] of taps(map.width, map.height, u, v, wrapS, wrapT)) for (let c = 0; c < 3; c++) rgb[c] += weight * linearOf(map.data[k * 4 + c]);
  return oklabOfLinear(...rgb);
}

function insetUv(map, point, centroid, inset) {
  const d = [(centroid[0] - point[0]) * map.width, (centroid[1] - point[1]) * map.height];
  const length = Math.hypot(d[0], d[1]);
  if (!length) return point;
  const step = Math.min(inset, length) / length;
  return [point[0] + (d[0] * step) / map.width, point[1] + (d[1] * step) / map.height];
}

function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const place = (p) => `[${p.map((x) => x.toFixed(4)).join(', ')}]`;

export function seams(glb, params = {}) {
  const { max = 0.04, per_edge = 8, inset = 1.5 } = params;
  return blockedOr(() => {
    const file = readGlb(glb);
    const seen = new Set();
    const prims = placed(file).filter((p) => {
      const key = `${p.mesh}/${p.primitive}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const triangles = texturedTriangles(file, prims);
    const maps = readMaps(file, triangles.map((t) => t.prim.baseColour));
    const unbaselined = process.env.DEEP_125_PLANT === 'seams-unbaselined';
    const random = mulberry32(seedOf(Buffer.from(glb)));
    const found = [];
    let seamCount = 0;
    for (const prim of prims.filter((p) => p.baseColour)) {
      const tris = triangles.filter((t) => t.prim === prim);
      const bc = prim.baseColour;
      const map = maps.get(bc.texture);
      const points = Array.from({ length: prim.count }, (_, i) => [prim.world[i * 3], prim.world[i * 3 + 1], prim.world[i * 3 + 2]]);
      const welded = weld(points, WELD);
      const edges = new Map();
      tris.forEach((tri, n) => {
        for (let k = 0; k < 3; k++) {
          const a = tri.v[k];
          const b = tri.v[(k + 1) % 3];
          const [lo, hi] = welded[a] < welded[b] ? [a, b] : [b, a];
          if (welded[lo] === welded[hi]) continue;
          const key = `${welded[lo]},${welded[hi]}`;
          if (!edges.has(key)) edges.set(key, []);
          edges.get(key).push({ n, ends: [lo, hi] });
        }
      });
      const uvOf = (n, vertex) => tris[n].uv[tris[n].v.indexOf(vertex)];
      const parent = tris.map((_, i) => i);
      const root = (i) => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]];
          i = parent[i];
        }
        return i;
      };
      const shared = [];
      for (const sides of edges.values()) {
        if (sides.length !== 2) continue;
        const [f, g] = sides;
        const seam = [0, 1].some((e) => {
          const p = uvOf(f.n, f.ends[e]);
          const q = uvOf(g.n, g.ends[e]);
          return Math.abs(p[0] - q[0]) > SAME_UV || Math.abs(p[1] - q[1]) > SAME_UV;
        });
        if (!seam) parent[root(f.n)] = root(g.n);
        shared.push({ f, g, seam });
      }
      for (const edge of shared) {
        let sum = 0;
        for (let s = 0; s < per_edge; s++) {
          const t = random();
          const side = ({ n, ends }) => {
            const a = uvOf(n, ends[0]);
            const b = uvOf(n, ends[1]);
            const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            const centroid = [0, 1].map((c) => (tris[n].uv[0][c] + tris[n].uv[1][c] + tris[n].uv[2][c]) / 3);
            const [u, v] = insetUv(map, at, centroid, inset);
            return oklabAt(map, u, v, bc.wrapS, bc.wrapT);
          };
          sum += deltaEOK(side(edge.f), side(edge.g));
        }
        edge.difference = per_edge ? sum / per_edge : 0;
      }
      const inner = new Map();
      for (const edge of shared.filter((e) => !e.seam)) {
        const chart = root(edge.f.n);
        if (!inner.has(chart)) inner.set(chart, []);
        inner.get(chart).push(edge.difference);
      }
      const baselines = new Map();
      for (const edge of shared.filter((e) => e.seam)) {
        seamCount++;
        const charts = [...new Set([root(edge.f.n), root(edge.g.n)])].sort((a, b) => a - b);
        const key = charts.join(',');
        if (!baselines.has(key)) baselines.set(key, median(charts.flatMap((c) => inner.get(c) ?? [])));
        const baseline = unbaselined ? 0 : baselines.get(key);
        if (edge.difference > max + baseline) {
          const ends = edge.f.ends.map((v) => points[v]);
          found.push(`the UV seam between ${place(ends[0])} and ${place(ends[1])} changes the base colour map ${map.name} by ΔEOK ${edge.difference.toFixed(3)}, over ${max} beyond the ${baseline.toFixed(3)} its charts' own edges change`);
        }
      }
    }
    return { found, readings: { seams: seamCount, failed: found.length } };
  });
}

function regionTriangles(prims, region) {
  if (Array.isArray(region?.faces)) {
    const wanted = new Set(region.faces);
    const out = [];
    let n = 0;
    for (const prim of prims) {
      for (let t = 0; t < prim.triangles.length / 3; t++, n++) if (wanted.has(n)) out.push({ prim, t });
    }
    const outside = region.faces.find((f) => !Number.isInteger(f) || f < 0 || f >= n);
    if (outside !== undefined) throw new Refused(`the region names the face ${outside}, but the source's faces are 0 to ${n - 1}`);
    return out;
  }
  if (typeof region?.material === 'string') {
    const named = prims.filter((p) => p.materialName === region.material);
    if (!named.length) throw new Refused(`the region names the material ${region.material}, which no primitive of the source uses`);
    return named.flatMap((prim) => Array.from({ length: prim.triangles.length / 3 }, (_, t) => ({ prim, t })));
  }
  throw new Refused('the edit names no region: give {faces: [u32]} or {material: string}');
}

function rasterize(mask, width, height, uv) {
  const p = uv.map(([u, v]) => [u * width, v * height]);
  const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
  if (!area) return;
  const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0])));
  const x1 = Math.min(width - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
  const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1])));
  const y1 = Math.min(height - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
  const side = (a, b, x, y) => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) * Math.sign(area);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const [cx, cy] = [x + 0.5, y + 0.5];
      if (side(p[0], p[1], cx, cy) >= 0 && side(p[1], p[2], cx, cy) >= 0 && side(p[2], p[0], cx, cy) >= 0) mask[y * width + x] = 1;
    }
  }
}

function dilate(mask, width, height, radius) {
  const pass = (src, length, count, at) => {
    const out = new Uint8Array(src.length);
    const sum = new Int32Array(length + 1);
    for (let line = 0; line < count; line++) {
      for (let i = 0; i < length; i++) sum[i + 1] = sum[i] + src[at(line, i)];
      for (let i = 0; i < length; i++) if (sum[Math.min(length, i + radius + 1)] - sum[Math.max(0, i - radius)] > 0) out[at(line, i)] = 1;
    }
    return out;
  };
  const rows = pass(mask, width, height, (y, x) => y * width + x);
  return pass(rows, height, width, (x, y) => y * width + x);
}

export function edit(source, result, params = {}) {
  const { region, padding = 4 } = params;
  return blockedOr(() => {
    const before = readGlb(source);
    const after = readGlb(result);
    const named = (glb) => primitives(glb).map((p) => ({ ...p, materialName: glb.json.materials?.[p.material]?.name }));
    const prims = named(before);
    const resultPrims = named(after);
    const chosen = regionTriangles(prims, region);
    const pairs = new Map();
    for (const prim of prims.filter((p) => p.baseColour)) {
      const twin = resultPrims.find((q) => q.mesh === prim.mesh && q.primitive === prim.primitive);
      if (!twin?.baseColour) throw new Refused(`the result has no base colour map for mesh ${prim.mesh} primitive ${prim.primitive}`);
      if (!pairs.has(prim.baseColour.texture)) pairs.set(prim.baseColour.texture, { from: prim.baseColour, to: twin.baseColour, faces: [] });
    }
    for (const { prim, t } of chosen) {
      if (!prim.baseColour) continue;
      const uv = prim.uvs[prim.baseColour.texCoord];
      if (!uv) throw new Refused(`mesh ${prim.mesh} primitive ${prim.primitive} has no TEXCOORD_${prim.baseColour.texCoord} for its base colour map`);
      const v = [0, 1, 2].map((k) => prim.triangles[t * 3 + k]);
      pairs.get(prim.baseColour.texture).faces.push(v.map((i) => [uv[i * 2], uv[i * 2 + 1]]));
    }
    if (!pairs.size) throw new Refused('the source has no base colour map to compare');
    const found = [];
    let changed = 0;
    for (const { from, to, faces } of pairs.values()) {
      const [a] = readMaps(before, [from]).values();
      const [b] = readMaps(after, [to]).values();
      if (a.width !== b.width || a.height !== b.height) {
        changed += a.width * a.height;
        found.push(`the result's base colour map ${b.name} is ${b.width}×${b.height}, not the source's ${a.width}×${a.height}, so none of its texels outside the region is kept`);
        continue;
      }
      const mask = new Uint8Array(a.width * a.height);
      for (const uv of faces) rasterize(mask, a.width, a.height, uv);
      const inside = dilate(mask, a.width, a.height, padding);
      let differing = 0;
      for (let i = 0; i < inside.length; i++) {
        if (inside[i]) continue;
        const at = i * 4;
        if (a.data[at] !== b.data[at] || a.data[at + 1] !== b.data[at + 1] || a.data[at + 2] !== b.data[at + 2] || a.data[at + 3] !== b.data[at + 3]) differing++;
      }
      changed += differing;
      if (differing) found.push(`${differing} texels of the base colour map ${a.name} outside the region, dilated by ${padding} px, differ from the source's`);
    }
    return { found, readings: { changed_outside: changed } };
  });
}
