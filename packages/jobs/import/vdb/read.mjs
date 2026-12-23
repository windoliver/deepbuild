import { inflateSync } from 'node:zlib';
import { unblosc } from './blosc.mjs';

export class Refused extends Error {
  constructor(code, reason) {
    super(reason);
    this.code = code;
  }
}

const MAGIC = 0x56444220n;
const MASK_COMPRESSION = 222;
const INSTANCING = 216;
const UUID = 218;
const COMPRESS_ZIP = 0x1;
const COMPRESS_ACTIVE_MASK = 0x2;
const COMPRESS_BLOSC = 0x4;
const NO_MASK_OR_INACTIVE_VALS = 0;
const NO_MASK_AND_ONE_INACTIVE_VAL = 2;
const MASK_AND_NO_INACTIVE_VALS = 3;
const MASK_AND_ONE_INACTIVE_VAL = 4;
const MASK_AND_TWO_INACTIVE_VALS = 5;
const NO_MASK_AND_ALL_VALS = 6;
const LEVELS = [5, 4, 3];
const MOST = 256;

class Reader {
  constructor(bytes) {
    this.b = bytes;
    this.at = 0;
  }
  need(n) {
    if (this.at + n > this.b.length) throw new Refused('vdb_short', `the file ends at byte ${this.b.length}, inside a field at ${this.at}`);
  }
  u8() { this.need(1); return this.b.readUInt8(this.at++); }
  i32() { this.need(4); const v = this.b.readInt32LE(this.at); this.at += 4; return v; }
  u32() { this.need(4); const v = this.b.readUInt32LE(this.at); this.at += 4; return v; }
  i64() { this.need(8); const v = this.b.readBigInt64LE(this.at); this.at += 8; return v; }
  f32() { this.need(4); const v = this.b.readFloatLE(this.at); this.at += 4; return v; }
  f64() { this.need(8); const v = this.b.readDoubleLE(this.at); this.at += 8; return v; }
  bytes(n) { this.need(n); const v = this.b.subarray(this.at, this.at + n); this.at += n; return v; }
  str() { return this.bytes(this.u32()).toString('latin1'); }
  vec3d() { return [this.f64(), this.f64(), this.f64()]; }
  mask(bits) {
    const words = this.bytes(bits / 8);
    return (i) => (words[i >> 3] >> (i & 7)) & 1;
  }
}

function halfToFloat(h) {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + f / 1024);
}

function skipMeta(r) {
  const count = r.i32();
  for (let i = 0; i < count; i++) {
    r.str();
    r.str();
    r.bytes(r.u32());
  }
}

function transformOf(r) {
  const type = r.str();
  const affine = (m) => (p) => [0, 1, 2].map((k) => m[k] * p[0] + m[k + 4] * p[1] + m[k + 8] * p[2] + m[k + 12]);
  if (type === 'UniformScaleMap' || type === 'ScaleMap') {
    const scale = r.vec3d();
    for (let i = 0; i < 4; i++) r.vec3d();
    return { voxel: scale, toWorld: (p) => p.map((x, k) => x * scale[k]) };
  }
  if (type === 'UniformScaleTranslateMap' || type === 'ScaleTranslateMap') {
    const move = r.vec3d();
    const scale = r.vec3d();
    for (let i = 0; i < 4; i++) r.vec3d();
    return { voxel: scale, toWorld: (p) => p.map((x, k) => x * scale[k] + move[k]) };
  }
  if (type === 'TranslationMap') {
    const move = r.vec3d();
    return { voxel: [1, 1, 1], toWorld: (p) => p.map((x, k) => x + move[k]) };
  }
  if (type === 'AffineMap') {
    const m = Array.from({ length: 16 }, () => r.f64());
    const toWorld = affine(m);
    const o = toWorld([0, 0, 0]);
    const voxel = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => Math.hypot(...toWorld(e).map((x, k) => x - o[k])));
    return { voxel, toWorld };
  }
  throw new Refused('vdb_transform', `the grid's transform is a ${JSON.stringify(type)}, which the convert doesn't read`);
}

function unbloscOr(packed, due) {
  try {
    return unblosc(packed, due);
  } catch (e) {
    throw new Refused('vdb_blosc', e.message);
  }
}

function readValues(r, ctx, count, valueMask) {
  let metadata = NO_MASK_AND_ALL_VALS;
  if (ctx.version >= MASK_COMPRESSION) metadata = r.u8();
  let inactive1 = ctx.background;
  let inactive0 = metadata === NO_MASK_OR_INACTIVE_VALS ? ctx.background : -ctx.background;
  if ([NO_MASK_AND_ONE_INACTIVE_VAL, MASK_AND_ONE_INACTIVE_VAL, MASK_AND_TWO_INACTIVE_VALS].includes(metadata)) {
    inactive0 = r.f32();
    if (metadata === MASK_AND_TWO_INACTIVE_VALS) inactive1 = r.f32();
  }
  let selection = () => 0;
  if ([MASK_AND_NO_INACTIVE_VALS, MASK_AND_ONE_INACTIVE_VAL, MASK_AND_TWO_INACTIVE_VALS].includes(metadata)) selection = r.mask(count);
  let stored = count;
  const masked = (ctx.compression & COMPRESS_ACTIVE_MASK) && metadata !== NO_MASK_AND_ALL_VALS && ctx.version >= MASK_COMPRESSION;
  if (masked) {
    stored = 0;
    for (let i = 0; i < count; i++) stored += valueMask(i);
  }
  const width = ctx.half ? 2 : 4;
  let data;
  if (ctx.half && stored === 0) {
    data = r.bytes(0);
  } else if (ctx.compression & (COMPRESS_BLOSC | COMPRESS_ZIP)) {
    const n = r.i64();
    const packed = r.bytes(Number(n < 0n ? -n : n));
    if (n <= 0n) data = packed;
    else data = ctx.compression & COMPRESS_BLOSC ? unbloscOr(packed, stored * width) : inflateSync(packed);
  } else {
    data = r.bytes(stored * width);
  }
  if (data.length !== stored * width) throw new Refused('vdb_values', `a node holds ${data.length} bytes of values where ${stored * width} were due`);
  const read = (k) => (ctx.half ? halfToFloat(data.readUInt16LE(k * 2)) : data.readFloatLE(k * 4));
  const out = new Float32Array(count);
  for (let i = 0, k = 0; i < count; i++) {
    if (!masked || valueMask(i)) out[i] = read(k++);
    else out[i] = selection(i) ? inactive1 : inactive0;
  }
  return out;
}

function childOrigin(origin, n, level) {
  const log = LEVELS[level];
  const below = LEVELS.slice(level + 1).reduce((a, b) => a + b, 0);
  const mask = (1 << log) - 1;
  return [n >> (2 * log), (n >> log) & mask, n & mask].map((x, k) => origin[k] + (x << below));
}

function readTopology(r, ctx, origin, level, nodes) {
  const log = LEVELS[level];
  const size = 1 << (3 * log);
  if (level === LEVELS.length - 1) {
    nodes.leaves.push({ origin, mask: r.mask(size) });
    return;
  }
  const childMask = r.mask(size);
  const valueMask = r.mask(size);
  const values = readValues(r, ctx, size, valueMask);
  const span = 1 << LEVELS.slice(level + 1).reduce((a, b) => a + b, 0);
  for (let n = 0; n < size; n++) {
    if (!childMask(n) && valueMask(n)) nodes.tiles.push({ origin: childOrigin(origin, n, level), span, value: values[n] });
  }
  for (let n = 0; n < size; n++) if (childMask(n)) readTopology(r, ctx, childOrigin(origin, n, level), level + 1, nodes);
}

function readTree(r, ctx) {
  r.i32();
  ctx.background = r.bytes(4).readFloatLE(0);
  const tiles = r.u32();
  const children = r.u32();
  const nodes = { leaves: [], tiles: [] };
  for (let i = 0; i < tiles; i++) {
    const origin = [r.i32(), r.i32(), r.i32()];
    const value = r.bytes(4).readFloatLE(0);
    if (r.u8()) nodes.tiles.push({ origin, span: 1 << 12, value });
  }
  for (let i = 0; i < children; i++) {
    const origin = [r.i32(), r.i32(), r.i32()];
    readTopology(r, ctx, origin, 0, nodes);
  }
  return nodes;
}

function readBuffers(r, ctx, nodes) {
  for (const leaf of nodes.leaves) {
    leaf.mask = r.mask(512);
    if (ctx.version < MASK_COMPRESSION) {
      r.bytes(12);
      r.u8();
    }
    leaf.values = readValues(r, ctx, 512, leaf.mask);
  }
}

export function boundsOf({ name, nodes }) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const grow = (k, x) => { if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; };
  for (const { origin, span } of nodes.tiles) for (let k = 0; k < 3; k++) { grow(k, origin[k]); grow(k, origin[k] + span - 1); }
  for (const { origin, mask } of nodes.leaves) {
    for (let n = 0; n < 512; n++) {
      if (!mask(n)) continue;
      grow(0, origin[0] + (n >> 6));
      grow(1, origin[1] + ((n >> 3) & 7));
      grow(2, origin[2] + (n & 7));
    }
  }
  if (!Number.isFinite(lo[0])) throw new Refused('vdb_empty', `the grid ${JSON.stringify(name)} has no active voxel`);
  return { lo, hi };
}

export function placeOf({ transform }, { lo, hi }, plant) {
  const middle = lo.map((l, k) => (l + hi[k]) / 2);
  if (plant === 'vdb_ignores_transform') return { center: middle, spacing: [1, 1, 1] };
  return { center: transform.toWorld(middle), spacing: transform.voxel };
}

export function denseOf(tree, plant) {
  const { name, background, nodes } = tree;
  tree.fill();
  const box = boundsOf(tree);
  const { lo, hi } = box;
  const dims = hi.map((h, k) => h - lo[k] + 1);
  const over = dims.findIndex((d) => d > MOST);
  if (over >= 0) throw new Refused('vdb_axis_over', `the grid ${JSON.stringify(name)}'s active bounds hold ${dims[over]} voxels along axis ${over}, over the ${MOST} a volume's axis holds`);
  const grid = new Float32Array(dims[0] * dims[1] * dims[2]).fill(background);
  const put = (p, v) => {
    const q = p.map((x, k) => x - lo[k]);
    if (q.some((x, k) => x < 0 || x >= dims[k])) return;
    grid[q[0] + dims[0] * (q[1] + dims[1] * q[2])] = v;
  };
  for (const t of nodes.tiles) {
    for (let x = 0; x < t.span; x++) for (let y = 0; y < t.span; y++) for (let z = 0; z < t.span; z++) put([t.origin[0] + x, t.origin[1] + y, t.origin[2] + z], t.value);
  }
  for (const leaf of nodes.leaves) {
    for (let n = 0; n < 512; n++) put([leaf.origin[0] + (n >> 6), leaf.origin[1] + ((n >> 3) & 7), leaf.origin[2] + (n & 7)], leaf.values[n]);
  }
  return { name, dims, dtype: 'f32', ...placeOf(tree, box, plant), grid: Buffer.from(grid.buffer) };
}

export function openVdb(bytes, wanted) {
  const r = new Reader(bytes);
  if (r.i64() !== MAGIC) throw new Refused('vdb_magic', 'the file has no OpenVDB magic number');
  const version = r.u32();
  if (version < INSTANCING) throw new Refused('vdb_version', `the file's format version is ${version}; the convert reads ${INSTANCING} and later`);
  r.u32();
  r.u32();
  const offsets = r.u8();
  if (version >= 220 && version < MASK_COMPRESSION) r.u32();
  if (version >= UUID) r.bytes(36);
  skipMeta(r);
  if (!offsets) throw new Refused('vdb_offsets', 'the file has no grid offsets');
  const count = r.i32();
  const grids = [];
  for (let i = 0; i < count; i++) {
    const name = r.str().split('\x1e')[0];
    const type = r.str();
    const parent = r.str();
    const [at, blocks, end] = [r.i64(), r.i64(), r.i64()];
    grids.push({ name, type, parent, at: Number(at), blocks: Number(blocks), end: Number(end) });
    if (Number(end) < r.at) throw new Refused('vdb_offsets', `the grid ${JSON.stringify(name)} ends at byte ${end}, before its own data`);
    r.at = Number(end);
  }
  const floats = grids.filter((g) => /^Tree_float_5_4_3(_HalfFloat)?$/.test(g.type) && g.parent === '');
  const g = wanted === undefined ? floats[0] : floats.find((f) => f.name === wanted);
  if (!g) {
    const names = grids.map((x) => `${x.name} (${x.type})`).join(', ') || 'none';
    throw new Refused('vdb_grid', wanted === undefined ? `the file holds no float grid; its grids are ${names}` : `the file holds no float grid named ${JSON.stringify(wanted)}; its grids are ${names}`);
  }
  r.at = g.at;
  const ctx = { name: g.name, version, half: g.type.endsWith('_HalfFloat'), compression: 0, background: 0 };
  if (version >= MASK_COMPRESSION) ctx.compression = r.u32();
  skipMeta(r);
  const transform = transformOf(r);
  const nodes = readTree(r, ctx);
  const fill = () => {
    r.at = g.blocks;
    readBuffers(r, ctx, nodes);
  };
  return { name: ctx.name, background: ctx.background, transform, nodes, fill };
}
