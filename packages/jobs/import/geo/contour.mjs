import { createHash } from 'node:crypto';
import { Refused } from './rings.mjs';
import { encodeShapes } from './shapes.mjs';
import { georeferenced, readTiff } from './tiff.mjs';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const M_PER_DEG = 111_320;
const MAX_LEVELS = 1000;

export function levelsOf(lo, hi, step) {
  const out = [];
  for (let k = Math.floor(lo / step) + 1; k * step < hi; k++) out.push(k * step);
  return out;
}

export function autoInterval(lo, hi) {
  for (let p = 10; ; p *= 10) for (const s of [1, 2, 2.5, 5]) if (levelsOf(lo, hi, s * p).length <= 20) return s * p;
}

export function trace(z, w, h, valid, level) {
  const links = new Map();
  const link = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) (links.get(x) ?? links.set(x, []).get(x)).push(y); };
  for (let j = 0; j + 1 < h; j++) {
    for (let i = 0; i + 1 < w; i++) {
      const k = j * w + i;
      const corners = [k, k + 1, k + 1 + w, k + w];
      if (!corners.every(valid)) continue;
      const up = corners.map((q) => z[q] >= level);
      const edges = [2 * k, 2 * (k + 1) + 1, 2 * (k + w), 2 * k + 1];
      const crossed = [0, 1, 2, 3].filter((n) => up[n] !== up[(n + 1) % 4]);
      if (crossed.length === 2) link(edges[crossed[0]], edges[crossed[1]]);
      else if (crossed.length === 4) {
        const middleUp = corners.reduce((s, q) => s + z[q], 0) / 4 >= level;
        for (let c = 0; c < 4; c++) if (up[c] !== middleUp) link(edges[(c + 3) % 4], edges[c]);
      }
    }
  }
  const point = (e) => {
    const k = e >> 1, i = k % w, j = (k - i) / w, other = e & 1 ? k + w : k + 1;
    const t = (level - z[k]) / (z[other] - z[k]);
    return e & 1 ? [i, j + t] : [i + t, j];
  };
  const seen = new Set();
  const walk = (start) => {
    const ids = [start];
    seen.add(start);
    for (let cur = start, prev = -1; ;) {
      const next = links.get(cur).find((n) => n !== prev && !seen.has(n)) ?? (prev !== -1 && links.get(cur).includes(start) && ids.length > 2 ? start : undefined);
      if (next === undefined) return ids;
      ids.push(next);
      if (next === start) return ids;
      seen.add(next); prev = cur; cur = next;
    }
  };
  const lines = [];
  const keys = [...links.keys()].sort((a, b) => a - b);
  for (const e of keys) if (!seen.has(e) && links.get(e).length === 1) lines.push(walk(e));
  for (const e of keys) if (!seen.has(e)) lines.push(walk(e));
  return lines
    .map((ids) => ({ points: ids.map(point).filter((p, n, all) => n === 0 || p[0] !== all[n - 1][0] || p[1] !== all[n - 1][1]) }))
    .filter((l) => l.points.length >= 2);
}

function smoothed(z, w, h, valid, sigma, [dx, dy]) {
  const pass = (src, n, stride, count, along, step) => {
    const s = sigma / step, r = Math.ceil(3 * s);
    const kernel = Array.from({ length: 2 * r + 1 }, (_, d) => Math.exp(-((d - r) ** 2) / (2 * s * s)));
    const out = new Float64Array(src.length).fill(NaN);
    for (let a = 0; a < count; a++) for (let b = 0; b < n; b++) {
      const k = a * along + b * stride;
      if (!valid(k)) continue;
      let sum = 0, weight = 0;
      for (let d = -r; d <= r; d++) {
        const q = b + d;
        if (q < 0 || q >= n || !valid(a * along + q * stride)) continue;
        sum += kernel[d + r] * src[a * along + q * stride]; weight += kernel[d + r];
      }
      out[k] = sum / weight;
    }
    return out;
  };
  return pass(pass(z, w, 1, h, w, dx), h, w, w, 1, dy);
}

export function rewritten(bytes, values, h) {
  const le = bytes.toString('latin1', 0, 2) === 'II';
  const u16 = (o) => (le ? bytes.readUInt16LE(o) : bytes.readUInt16BE(o));
  const u32 = (o) => (le ? bytes.readUInt32LE(o) : bytes.readUInt32BE(o));
  const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8 };
  const DROP = new Set([258, 259, 273, 277, 278, 279, 284, 317, 322, 323, 324, 325, 339]);
  const ifd = u32(4);
  const kept = Array.from({ length: u16(ifd) }, (_, i) => ifd + 2 + 12 * i).flatMap((at) => {
    const [tag, type, n] = [u16(at), u16(at + 2), u32(at + 4)];
    if (DROP.has(tag)) return [];
    const size = (SIZE[type] ?? 1) * n, from = size <= 4 ? at + 8 : u32(at + 8);
    const raw = Buffer.from(bytes.subarray(from, from + size));
    if (!le) for (let o = 0, s = type === 5 || type === 10 ? 4 : SIZE[type] ?? 1; s > 1 && o + s <= raw.length; o += s) raw.subarray(o, o + s).reverse();
    return [{ tag, type, n, raw }];
  });
  const short = (tag, v) => ({ tag, type: 3, n: 1, raw: Buffer.from(Uint16Array.of(v, 0).buffer) });
  const long = (tag, v) => ({ tag, type: 4, n: 1, raw: Buffer.from(Uint32Array.of(v).buffer) });
  const data = Buffer.from(Float32Array.from(values).buffer);
  const tags = [...kept, short(258, 32), short(259, 1), long(273, 0), short(277, 1), long(278, h), long(279, data.length), short(339, 3)].sort((a, b) => a.tag - b.tag);
  const head = 8 + 2 + 12 * tags.length + 4;
  let extra = head;
  const placed = tags.map((t) => { const at = t.raw.length > 4 ? extra : null; if (at !== null) extra += t.raw.length + (t.raw.length & 1); return at; });
  const out = Buffer.alloc(extra + data.length);
  out.write('II', 0, 'latin1'); out.writeUInt16LE(42, 2); out.writeUInt32LE(8, 4); out.writeUInt16LE(tags.length, 8);
  tags.forEach((t, i) => {
    const at = 10 + 12 * i;
    out.writeUInt16LE(t.tag, at); out.writeUInt16LE(t.type, at + 2); out.writeUInt32LE(t.n, at + 4);
    if (t.tag === 273) out.writeUInt32LE(extra, at + 8);
    else if (placed[i] === null) t.raw.copy(out, at + 8);
    else { out.writeUInt32LE(placed[i], at + 8); t.raw.copy(out, placed[i]); }
  });
  data.copy(out, extra);
  return out;
}

function contours(params, inputs) {
  const given = (Array.isArray(inputs?.heights) ? inputs.heights : [inputs?.heights]).filter((b) => b !== undefined).map((b) => Buffer.from(String(b), 'base64'));
  const bytes = given.find((b) => sha256(b) === params.heights);
  if (!bytes) throw new Refused('geo.input', `heights names ${params.heights}, which no input holds`);
  const tiff = readTiff(bytes);
  const geo = georeferenced(tiff);
  if (!geo.geographic) throw new Refused('geo.crs', 'the heights are on a projected grid; contours are written in longitude and latitude, so they take a geographic one');
  const { width: w, height: h, nodata } = tiff;
  const valid = (k) => Number.isFinite(tiff.values[k]) && tiff.values[k] !== nodata;
  const index = params.index ?? 5;
  if (!Number.isInteger(index) || index < 1 || index > 255) throw new Refused('geo.params', `index is ${JSON.stringify(params.index)}, not a whole number from 1 to 255`);
  const smooth = params.smooth ?? 'none';
  let z = tiff.values, surface = sha256(bytes);
  if (smooth !== 'none') {
    if (!(Number(smooth?.sigma) > 0)) throw new Refused('geo.params', `smooth is ${JSON.stringify(smooth)}, neither none nor {sigma: m} above 0`);
    const [x0, y0] = geo.toModel(0, 0), [x1] = geo.toModel(1, 0), [, y1] = geo.toModel(0, 1);
    const lat = geo.toModel(w / 2, h / 2)[1];
    z = smoothed(z, w, h, valid, Number(smooth.sigma), [Math.abs(x1 - x0) * M_PER_DEG * Math.cos((lat * Math.PI) / 180), Math.abs(y1 - y0) * M_PER_DEG]);
    z = z.map((v, k) => (valid(k) ? Math.fround(v) : tiff.values[k]));
    surface = sha256(rewritten(bytes, z, h));
  }
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < z.length; k++) if (valid(k)) { lo = Math.min(lo, z[k]); hi = Math.max(hi, z[k]); }
  if (lo === Infinity) throw new Refused('geo.no_coverage', 'the heights hold no valid sample');
  const interval = params.interval === 'auto' ? autoInterval(lo, hi) : Number(params.interval);
  if (!(interval > 0)) throw new Refused('geo.params', `interval is ${JSON.stringify(params.interval)}, neither auto nor metres above 0`);
  if ((hi - lo) / interval > MAX_LEVELS) throw new Refused('geo.params', `interval ${interval} m gives over ${MAX_LEVELS} levels between ${lo} and ${hi} m`);
  const levels = levelsOf(lo, hi, interval);
  const lines = levels.flatMap((level) => trace(z, w, h, valid, level).map((l, n) => ({
    key: `${level} m ${n + 1}`,
    refs: [],
    points: l.points.map(([c, r]) => geo.toModel(c, r)),
    rows: [{ from: 0, to: 0, cells: [level, Math.round(level / interval) % index === 0] }],
  })));
  const shapes = encodeShapes({
    arcs: lines.map((l) => l.points),
    columns: [{ name: 'elevation', type: 'f64' }, { name: 'index', type: 'bool' }],
    regions: [],
    lines: lines.map((l, a) => ({ key: l.key, refs: [a + 1], rows: l.rows })),
  });
  return { shapes, report: Buffer.from(JSON.stringify({ interval, levels, index, smooth, surface })) };
}

function answer(line) {
  try {
    const { params, inputs } = JSON.parse(line);
    const out = contours(params ?? {}, inputs ?? {});
    return `${JSON.stringify({ outputs: Object.fromEntries(Object.entries(out).map(([n, b]) => [n, b.toString('base64')])) })}\n`;
  } catch (e) {
    return `${JSON.stringify({ refused: `${e instanceof Refused ? e.code : 'geo_unreadable'}: ${e.message}` })}\n`;
  }
}

if (import.meta.main) {
  let held = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { held += chunk; });
  process.stdin.on('end', () => { for (const line of held.split('\n')) if (line.trim()) process.stdout.write(answer(line)); });
}
