import { inflateSync } from 'node:zlib';
import { evaluate, FIELDS, point, points } from '../tool/canvas.mjs';
import { readMesh } from './mesh.mjs';
import { readGlb, recast } from './rays.mjs';

const SHOWN = 3;

function decode(bytes, map) {
  const b = Buffer.from(bytes);
  if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47) throw Error(`${map} is no PNG`);
  let at = 8;
  let w = 0, h = 0;
  const data = [];
  while (at < b.length) {
    const len = b.readUInt32BE(at);
    const type = b.toString('ascii', at + 4, at + 8);
    const body = b.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      [w, h] = [body.readUInt32BE(0), body.readUInt32BE(4)];
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw Error(`${map} isn't 8-bit RGBA`);
    }
    if (type === 'IDAT') data.push(body);
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(data));
  const row = w * 4;
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x += 1) {
      const v = raw[y * (row + 1) + 1 + x];
      const a = x >= 4 ? px[y * row + x - 4] : 0;
      const up = y > 0 ? px[(y - 1) * row + x] : 0;
      const c = x >= 4 && y > 0 ? px[(y - 1) * row + x - 4] : 0;
      const p = a + up - c;
      const near = Math.abs(p - a) <= Math.abs(p - up) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up) <= Math.abs(p - c) ? up : c;
      px[y * row + x] = (v + [0, a, up, (a + up) >> 1, near][f]) & 0xff;
    }
  }
  return { w, h, px };
}

const linear = (v) => Math.min(1, Math.max(0, v));
const code = (v) => Math.round(linear(v) * 255);
const encoded = (c) => (linear(c) <= 0.0031308 ? 12.92 * linear(c) : 1.055 * linear(c) ** (1 / 2.4) - 0.055);

function expected(map, s) {
  if (map === 'base_color') return [code(encoded(s[0])), code(encoded(s[1])), code(encoded(s[2])), code(s[3])];
  if (map === 'normal') return [s[6], s[7], s[8]].map((v) => code((v + 1) / 2)).concat(255);
  if (map === 'metallic') return [code(s[4]), code(s[4]), code(s[4]), 255];
  if (map === 'roughness') return [code(s[5]), code(s[5]), code(s[5]), 255];
  return [code(encoded(s[9])), code(encoded(s[10])), code(encoded(s[11])), 255];
}

const off = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
const show = (v) => `(${Array.from(v).join(', ')})`;

function read(job, outputs) {
  const params = job.params;
  const asset = params.from === 'asset';
  const first = (name) => Buffer.from(String([job.inputs?.[name] ?? ''].flat()[0] ?? ''), 'base64');
  const document = asset ? null : JSON.parse(first('document').toString('utf8'));
  const meshes = [job.inputs?.mesh ?? []].flat().filter(Boolean).map((m) => readMesh(Buffer.from(String(m), 'base64')));
  const maps = {};
  for (const map of params.maps) {
    const got = decode(Buffer.from(String(outputs[map] ?? ''), 'base64'), map);
    if (got.w !== params.size || got.h !== params.size) throw Error(`${map} is ${got.w} × ${got.h}, not ${params.size} × ${params.size}`);
    maps[map] = got.px;
  }
  const material = asset ? null : params.mode === 'tile'
    ? params.tiles.materials[0]
    : Object.entries(document.items ?? {}).find(([, i]) => i?.kind === 'material@1')?.[0];
  const source = asset ? readGlb(params, first('source')) : null;
  return { params, document, mesh: meshes[0], maps, material, source };
}

function inside(mesh, size) {
  const found = new Map();
  mesh.faces.forEach((f, face) => {
    const [a, b, c] = f.map((v) => mesh.uv1[v]);
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-18) return;
    const us = [a[0], b[0], c[0]];
    const vs = [a[1], b[1], c[1]];
    for (let j = Math.max(0, Math.floor(Math.min(...vs) * size - 1)); j <= Math.min(size - 1, Math.ceil(Math.max(...vs) * size + 1)); j += 1) {
      for (let i = Math.max(0, Math.floor(Math.min(...us) * size - 1)); i <= Math.min(size - 1, Math.ceil(Math.max(...us) * size + 1)); i += 1) {
        if (found.has(j * size + i)) continue;
        const [u, v] = [(i + 0.5) / size, (j + 0.5) / size];
        const wa = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / den;
        const wb = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / den;
        const wc = 1 - wa - wb;
        if (wa >= -1e-9 && wb >= -1e-9 && wc >= -1e-9) found.set(j * size + i, { face, w: [wa, wb, wc] });
      }
    }
  });
  return found;
}

function normalOf(p) {
  const e1 = [0, 1, 2].map((k) => p[1][k] - p[0][k]);
  const e2 = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = Math.hypot(...n);
  return l > 0 ? n.map((v) => v / l) : [0, 0, 1];
}

function uvTangent(p, uv, n) {
  const e1 = [0, 1, 2].map((k) => p[1][k] - p[0][k]);
  const e2 = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
  const [s1, t1, s2, t2] = [uv[1][0] - uv[0][0], uv[1][1] - uv[0][1], uv[2][0] - uv[0][0], uv[2][1] - uv[0][1]];
  const det = s1 * t2 - s2 * t1;
  if (Math.abs(det) < 1e-20) return [1, 0, 0, 1];
  const t = [0, 1, 2].map((k) => (e1[k] * t2 - e2[k] * t1) / det);
  const l = Math.hypot(...t);
  if (!(l > 0)) return [1, 0, 0, 1];
  const b = [0, 1, 2].map((k) => (e2[k] * s1 - e1[k] * s2) / det);
  const c = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  return [...t.map((v) => v / l), c[0] * b[0] + c[1] * b[1] + c[2] * b[2] < 0 ? -1 : 1];
}

function canvasAt(job, texels, where) {
  const out = points(texels.length);
  texels.forEach((spot, n) => point(out, n, where(spot)));
  return evaluate(job, out);
}

function compare(maps, texels, values, at, say) {
  const found = [];
  for (const [map, px] of Object.entries(maps)) {
    let shown = 0;
    texels.forEach((k, n) => {
      const want = expected(map, values.subarray(n * FIELDS, n * FIELDS + FIELDS));
      const got = px.subarray(at(k) * 4, at(k) * 4 + 4);
      if (off(Array.from(got), want) > 1 && shown++ < SHOWN) found.push(say(map, k, show(got), show(want)));
    });
  }
  return found;
}

function job(r, period) {
  return { document: r.document, material: r.material, t: r.params.t ?? 0, period, clamps: false };
}

function tileSpot(size, tile) {
  return ([i, j]) => {
    const [u, v] = [(i + 0.5) / size, (j + 0.5) / size];
    return { position: [u * tile, (1 - v) * tile, 0], normal: [0, 0, 1], uv0: [u, v], tangent: [1, 0, 0, 1], face: [0, 0, 1] };
  };
}

const degrees = (a, b) => (Math.acos(Math.max(-1, Math.min(1, a.reduce((s, v, k) => s + v * b[k], 0)))) * 180) / Math.PI;
const decoded = (px, k, flip) => {
  const n = [0, 1, 2].map((c) => (px[k * 4 + c] * 2) / 255 - 1);
  if (flip) n[1] = -n[1];
  const l = Math.hypot(...n);
  return l > 0 ? n.map((v) => v / l) : [0, 0, 0];
};

function checkCast(r) {
  const { size, cage } = r.params;
  const found = inside(r.mesh, size);
  const texels = [...found.keys()].sort((a, b) => a - b);
  const cast = recast(r.mesh, r.source, r.params, texels.map((k) => found.get(k)), (face, w) => {
    const p = r.mesh.faces[face].map((v) => r.mesh.positions[v]);
    const flat = normalOf(p);
    const smooth = r.mesh.normals && r.mesh.faces[face].map((v) => r.mesh.normals[v]);
    const sum = smooth ? [0, 1, 2].map((c) => w[0] * smooth[0][c] + w[1] * smooth[1][c] + w[2] * smooth[2][c]) : flat;
    const n = Math.hypot(...sum) > 0 ? sum.map((v) => v / Math.hypot(...sum)) : flat;
    const tw = uvTangent(p, r.mesh.faces[face].map((v) => r.mesh.uv1[v]), flat);
    const along = tw.slice(0, 3).reduce((s, v, k) => s + v * n[k], 0);
    const lt = tw.slice(0, 3).map((v, k) => v - along * n[k]);
    const t = lt.map((v) => v / Math.hypot(...lt));
    const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]].map((v) => -tw[3] * v);
    return { at: [0, 1, 2].map((c) => w[0] * p[0][c] + w[1] * p[1][c] + w[2] * p[2][c]), n, t, b };
  });
  const out = [];
  const missed = texels.filter((_, s) => !cast[s].hit);
  if (missed.length) {
    const chartOf = charts(r.mesh);
    const named = [...new Set(missed.map((k) => chartOf[found.get(k).face]))].sort((a, b) => a - b);
    const gap = cast.reduce((g, c) => (!c.hit && c.gap !== null && c.gap > g ? c.gap : g), -1);
    const fix = gap >= 0 ? `a cage of ${(Math.ceil(gap * 1e5) / 1e5).toFixed(5)} m fixes it` : 'no cage within distance fixes it';
    out.push(`bake.texels: ${missed.length} of ${texels.length} covered texels (${((missed.length / texels.length) * 100).toFixed(2)}%) missed the source from a cage of ${cage} m; the largest gap is ${gap >= 0 ? `${gap.toFixed(6)} m` : 'past distance'}, so ${fix}; they lie in charts ${named.join(', ')}`);
  }
  const hits = texels.map((k, s) => [k, cast[s]]).filter(([, c]) => c.hit);
  if (r.maps.normal && hits.length) {
    const angles = (flip) => hits.map(([k, c]) => degrees(decoded(r.maps.normal, k, flip), c.normal.map((v) => v / Math.hypot(...c.normal)))).sort((a, b) => a - b);
    const share = (list) => list.filter((a) => a <= 3).length / list.length;
    const [plain, flipped] = [angles(false), angles(true)];
    if (share(plain) < 0.99) {
      const convention = share(flipped) >= 0.99 ? `; read with green as −Y, ${(share(flipped) * 100).toFixed(2)}% are within 3°: a normal_convention error (convention error), green written as −Y where +y was asked` : '';
      out.push(`bake.texels: normal decodes within 3° of the source's normal at ${(share(plain) * 100).toFixed(2)}% of ${hits.length} hit texels, under 99%; its 99th-percentile texel is ${plain[Math.floor(0.99 * (plain.length - 1))].toFixed(2)}° off${convention}`);
    }
  }
  if (r.maps.curvature && hits.length) {
    const sizes = hits.map(([, c]) => Math.abs(c.dh)).sort((a, b) => a - b);
    const scale = sizes[Math.floor(0.99 * (sizes.length - 1))];
    let shown = 0;
    for (const [k, c] of hits) {
      const want = Math.round(Math.min(1, Math.max(0, scale > 0 ? 0.5 + (0.5 * c.dh) / scale : 0.5)) * 255);
      const got = Array.from(r.maps.curvature.subarray(k * 4, k * 4 + 4));
      if (off(got, [want, want, want, 255]) > 1 && shown++ < SHOWN) out.push(`bake.texels: curvature texel (${k % size}, ${Math.floor(k / size)}) is ${show(got)}, the source's curvature recast is ${want}`);
    }
  }
  return out;
}

export function checkTexels(spec) {
  const r = read(spec.job, spec.outputs);
  if (r.params.from === 'asset') return checkCast(r);
  const { size } = r.params;
  if (r.params.mode === 'tile') {
    const periodic = r.params.tiles.periodic === true;
    const texels = Array.from({ length: size * size }, (_, k) => [k % size, Math.floor(k / size)]);
    const values = canvasAt(job(r, periodic ? [r.params.tiles.tile, r.params.tiles.tile] : null), texels, tileSpot(size, r.params.tiles.tile));
    return compare(r.maps, texels, values, ([i, j]) => j * size + i, (map, [i, j], got, want) => `bake.texels: ${map} texel (${i}, ${j}) is ${got}, the canvas evaluates ${want}`);
  }
  const found = inside(r.mesh, size);
  const texels = [...found.keys()].sort((a, b) => a - b);
  const values = canvasAt(job(r, null), texels, (k) => {
    const { face, w } = found.get(k);
    const f = r.mesh.faces[face];
    const p = f.map((v) => r.mesh.positions[v]);
    const blend = (vs) => [0, 1, 2].slice(0, vs[0].length).map((c) => w[0] * vs[0][c] + w[1] * vs[1][c] + w[2] * vs[2][c]);
    const flat = normalOf(p);
    const n = r.mesh.normals ? blend(f.map((v) => r.mesh.normals[v])) : flat;
    const l = Math.hypot(...n);
    const uv0 = r.mesh.uv0 ? f.map((v) => r.mesh.uv0[v]) : null;
    return {
      position: blend(p), normal: l > 0 ? n.map((v) => v / l) : flat,
      uv0: uv0 ? [0, 1].map((c) => w[0] * uv0[0][c] + w[1] * uv0[1][c] + w[2] * uv0[2][c]) : [0, 0],
      tangent: uv0 ? uvTangent(p, uv0, flat) : [1, 0, 0, 1], face: flat,
    };
  });
  return compare(r.maps, texels, values, (k) => k, (map, k, got, want) => `bake.texels: ${map} texel (${k % size}, ${Math.floor(k / size)}) is ${got}, the canvas evaluates ${want}`);
}

export function checkWrap(spec) {
  const r = read(spec.job, spec.outputs);
  if (r.params.mode !== 'tile' || r.params.tiles.periodic !== true) return [];
  const { size } = r.params;
  const tile = r.params.tiles.tile;
  const past = Array.from({ length: size }, (_, n) => [[size, n], [n, size]]).flat();
  const values = canvasAt(job(r, [tile, tile]), past, tileSpot(size, tile));
  const found = [];
  for (const [map, px] of Object.entries(r.maps)) {
    const worst = { left: null, top: null };
    past.forEach(([i, j], n) => {
      const edge = i === size ? 'left' : 'top';
      const k = edge === 'left' ? j * size : i;
      const got = Array.from(px.subarray(k * 4, k * 4 + 4));
      const want = expected(map, values.subarray(n * FIELDS, n * FIELDS + FIELDS));
      const d = off(got, want);
      if (d > 1 && (!worst[edge] || d > worst[edge].d)) worst[edge] = { d, at: edge === 'left' ? j : i, got, want };
    });
    if (worst.left) found.push(`bake.wrap: ${map} left edge differs from the canvas one texel past the right edge at row ${worst.left.at} by ${worst.left.d} codes: ${show(worst.left.got)} against ${show(worst.left.want)}`);
    if (worst.top) found.push(`bake.wrap: ${map} top edge differs from the canvas one texel past the bottom edge at column ${worst.top.at} by ${worst.top.d} codes: ${show(worst.top.got)} against ${show(worst.top.want)}`);
  }
  return found;
}

function charts(mesh) {
  const parent = mesh.faces.map((_, f) => f);
  const root = (f) => (parent[f] === f ? f : (parent[f] = root(parent[f])));
  const byVertex = new Map();
  mesh.faces.forEach((f, face) => f.forEach((v) => {
    if (byVertex.has(v)) parent[root(face)] = root(byVertex.get(v));
    else byVertex.set(v, face);
  }));
  const ids = new Map();
  return mesh.faces.map((_, f) => {
    const r = root(f);
    if (!ids.has(r)) ids.set(r, ids.size);
    return ids.get(r);
  });
}

function rims(mesh, chartOf) {
  const count = new Map();
  mesh.faces.forEach((f) => f.forEach((a, n) => {
    const b = f[(n + 1) % 3];
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    count.set(key, (count.get(key) ?? 0) + 1);
  }));
  const out = new Map();
  mesh.faces.forEach((f, face) => f.forEach((a, n) => {
    const b = f[(n + 1) % 3];
    if (count.get(a < b ? `${a} ${b}` : `${b} ${a}`) !== 1) return;
    const c = chartOf[face];
    if (!out.has(c)) out.set(c, []);
    out.get(c).push([a, b]);
  }));
  return out;
}

function nearestRim(mesh, edges, size, [x, y]) {
  let best = null;
  for (const [a, b] of edges) {
    const [p, q] = [mesh.uv1[a].map((v) => v * size), mesh.uv1[b].map((v) => v * size)];
    const d = [q[0] - p[0], q[1] - p[1]];
    const t = Math.max(0, Math.min(1, ((x - p[0]) * d[0] + (y - p[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
    const dist = Math.hypot(p[0] + t * d[0] - x, p[1] + t * d[1] - y);
    if (!best || dist < best.dist) best = { dist, a, b };
  }
  return best;
}

export function checkPadding(spec) {
  const r = read(spec.job, spec.outputs);
  if (r.params.mode !== 'atlas') return [];
  const { size } = r.params;
  const reach = r.params.padding ?? 8;
  const found = inside(r.mesh, size);
  const chartOf = charts(r.mesh);
  const edges = rims(r.mesh, chartOf);
  const nearest = new Map();
  for (const k of found.keys()) {
    const [i, j] = [k % size, Math.floor(k / size)];
    for (let y = Math.max(0, j - reach); y <= Math.min(size - 1, j + reach); y += 1) {
      for (let x = Math.max(0, i - reach); x <= Math.min(size - 1, i + reach); x += 1) {
        const o = y * size + x;
        const d = (x - i) ** 2 + (y - j) ** 2;
        if (found.has(o) || d > reach * reach) continue;
        const was = nearest.get(o);
        if (!was || d < was.d || (d === was.d && k < was.from)) nearest.set(o, { d, from: k });
      }
    }
  }
  const out = [];
  for (const [map, px] of Object.entries(r.maps)) {
    let shown = 0;
    for (const [o, { from }] of [...nearest].sort((a, b) => a[0] - b[0])) {
      const got = Array.from(px.subarray(o * 4, o * 4 + 4));
      const want = Array.from(px.subarray(from * 4, from * 4 + 4));
      if (off(got, want) === 0 || shown++ >= SHOWN) continue;
      const chart = chartOf[found.get(from).face];
      const rim = nearestRim(r.mesh, edges.get(chart) ?? [], size, [(o % size) + 0.5, Math.floor(o / size) + 0.5]);
      out.push(`bake.padding: ${map} texel (${o % size}, ${Math.floor(o / size)}) beside chart ${chart} edge ${rim ? `${rim.a}–${rim.b}` : 'none'} is ${show(got)}, its nearest chart texel is ${show(want)}`);
    }
  }
  return out;
}

export const CHECKS = { 'bake.texels': checkTexels, 'bake.wrap': checkWrap, 'bake.padding': checkPadding };
