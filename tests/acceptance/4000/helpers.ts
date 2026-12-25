import { spawnSync } from 'node:child_process';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type V3 = readonly [number, number, number];
type JsonObject = { [key: string]: unknown };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TOOL = join(REPO, 'packages', 'jobs', 'import', 'vdb', 'vdb.mjs');
const LAYOUT = 'volume.sparse@1';

export const AC = {
  1: 'AC1 #4000.600ee0c7',
  2: 'AC2 #4000.d3314881',
  3: 'AC3 #4000.95e5b9cc',
  4: 'AC4 #4000.2e9810cb',
} as const;

export type Planted = 'sparse_global_majorant' | 'sparse_cap_after_pool';

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly (string | RegExp)[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) {
    const hit = failures.some((f) => (typeof name === 'string' ? f.includes(name) : name.test(f)));
    expect(hit, `${what}: a failure names ${String(name)}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}

const SIDE = 8;
const BRICK_VOXELS = 512;
const HEADER_BYTES = 32;
const BRICK_BYTES = BRICK_VOXELS * 2;
const BOUND_BYTES = 8;

const product = (v: V3): number => v[0] * v[1] * v[2];
const coarseOf = (dims: V3): V3 => [Math.ceil(dims[0] / SIDE), Math.ceil(dims[1] / SIDE), Math.ceil(dims[2] / SIDE)];
const maskBytesOf = (dims: V3): number => 4 * Math.ceil(product(coarseOf(dims)) / 32);
export const sparseBytes = (dims: V3, bricks: number): number => HEADER_BYTES + maskBytesOf(dims) + bricks * (BRICK_BYTES + BOUND_BYTES);
export const denseHalfBytes = (dims: V3): number => product(dims) * 2;

function binadeOf(value: number): number {
  const size = Math.abs(value);
  let e = -14;
  while (size >= 2 ** (e + 1)) e++;
  return e;
}
const halfSpacing = (value: number): number => 2 ** (binadeOf(value) - 10);

function nearestEven(x: number): number {
  const low = Math.floor(x);
  const part = x - low;
  return part > 0.5 || (part === 0.5 && low % 2 === 1) ? low + 1 : low;
}
const halfBits = (value: number): number => (value < 0 ? 0x8000 : 0) + (binadeOf(value) + 14) * 1024 + nearestEven(Math.abs(value) / halfSpacing(value));

function widened(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
  const e = (bits >> 10) & 31;
  const f = bits & 1023;
  if (e === 31) return f ? NaN : sign * Infinity;
  return e === 0 ? sign * f * 2 ** -24 : sign * (1024 + f) * 2 ** (e - 25);
}
const HALVES = Float32Array.from({ length: 65536 }, (_, bits) => widened(bits));

export type Plume = {
  readonly name: string;
  readonly dims: V3;
  readonly low: V3;
  readonly centre: V3;
  readonly radius: number;
  readonly core: number;
  readonly wisps: readonly V3[];
};

export const BIG: Plume = {
  name: 'density', dims: [512, 512, 512], low: [-256, 0, 128], centre: [250.3, 262.7, 241.1], radius: 147.4, core: 130,
  wisps: [[0, 0, 0], [511, 511, 511]],
};
export const SMALL: Plume = {
  name: 'density', dims: [64, 64, 64], low: [-24, 8, -40], centre: [31.3, 32.6, 30.9], radius: 27.4, core: 16, wisps: [],
};

const PEAK = 12;
const CORE_VALUE = Math.fround(9.7);
const WISP_VALUE = Math.fround(0.0123);

function plumeValue(p: Plume, x: number, y: number, z: number): number {
  const d = Math.sqrt((x - p.centre[0]) ** 2 + (y - p.centre[1]) ** 2 + (z - p.centre[2]) ** 2);
  if (d <= p.core) return CORE_VALUE;
  if (d <= p.radius) {
    const taper = 1 - (0.99 * (d - p.core)) / (p.radius - p.core);
    return Math.fround(PEAK * taper * (0.05 + (0.95 * ((7 * x + 131 * y + 1031 * z) % 1024)) / 1024));
  }
  return p.wisps.some((w) => w[0] === x && w[1] === y && w[2] === z) ? WISP_VALUE : 0;
}

const EMPTY = 0;
const LEAF = 1;
const TILE = 2;

function reach(centre: number, low: number, far: boolean): number {
  const ends = [Math.abs(low - centre), Math.abs(low + SIDE - 1 - centre)];
  if (far) return Math.max(...ends);
  return centre >= low && centre <= low + SIDE - 1 ? 0 : Math.min(...ends);
}

type Bricks = { readonly coarse: V3; readonly kinds: Uint8Array; readonly count: number };

function bricksOf(p: Plume): Bricks {
  const coarse = coarseOf(p.dims);
  const kinds = new Uint8Array(product(coarse));
  const wispy = new Set(p.wisps.map((w) => w.map((c) => Math.floor(c / SIDE)).join()));
  let count = 0;
  for (let n = 0; n < kinds.length; n++) {
    const cell = cellOf(coarse, n);
    const low = cell.map((c) => c * SIDE);
    const span = (far: boolean): number => Math.hypot(...low.map((l, k) => reach(p.centre[k]!, l, far)));
    if (span(true) <= p.core) kinds[n] = TILE;
    else if (wispy.has(cell.join()) || (span(false) <= p.radius && leafOf(p, cell).active)) kinds[n] = LEAF;
    if (kinds[n] !== EMPTY) count++;
  }
  return { coarse, kinds, count };
}

const cellOf = (coarse: V3, n: number): V3 => [n % coarse[0], Math.floor(n / coarse[0]) % coarse[1], Math.floor(n / (coarse[0] * coarse[1]))];
const cellNumber = (coarse: V3, c: V3): number => c[0] + coarse[0] * (c[1] + coarse[1] * c[2]);

function leafOf(p: Plume, cell: V3): { mask: Uint8Array; values: Float32Array; active: number } {
  const mask = new Uint8Array(BRICK_VOXELS / 8);
  const values = new Float32Array(BRICK_VOXELS);
  let active = 0;
  for (let n = 0; n < BRICK_VOXELS; n++) {
    const value = plumeValue(p, cell[0] * SIDE + (n >> 6), cell[1] * SIDE + ((n >> 3) & 7), cell[2] * SIDE + (n & 7));
    if (value === 0) continue;
    values[n] = value;
    mask[n >> 3]! |= 1 << (n & 7);
    active++;
  }
  return { mask, values, active };
}

export function occupiedShare(p: Plume): number {
  const { coarse, kinds } = bricksOf(p);
  let active = 0;
  kinds.forEach((kind, n) => { active += kind === TILE ? BRICK_VOXELS : kind === LEAF ? leafOf(p, cellOf(coarse, n)).active : 0; });
  return active / product(p.dims);
}
export const plumeBytes = (p: Plume): number => sparseBytes(p.dims, bricksOf(p).count);

class Bytes {
  private held: Buffer;
  at = 0;
  constructor(room: number) { this.held = Buffer.alloc(room); }
  private take(n: number): number {
    if (this.at + n > this.held.length) this.held = Buffer.concat([this.held, Buffer.alloc(Math.max(this.held.length, n))]);
    this.at += n;
    return this.at - n;
  }
  u8(v: number): void { const at = this.take(1); this.held.writeUInt8(v, at); }
  i32(v: number): void { const at = this.take(4); this.held.writeInt32LE(v, at); }
  u32(v: number): void { const at = this.take(4); this.held.writeUInt32LE(v, at); }
  i64(v: number): void { const at = this.take(8); this.held.writeBigInt64LE(BigInt(v), at); }
  f32(v: number): void { const at = this.take(4); this.held.writeFloatLE(v, at); }
  vec3i(v: V3): void { v.forEach((c) => this.i32(c)); }
  vec3d(v: V3): void { v.forEach((c) => { const at = this.take(8); this.held.writeDoubleLE(c, at); }); }
  raw(b: Uint8Array): void { const at = this.take(b.length); this.held.set(b, at); }
  str(s: string): void { const b = Buffer.from(s, 'utf8'); this.u32(b.length); this.raw(b); }
  setI64(at: number, v: number): void { this.held.writeBigInt64LE(BigInt(v), at); }
  done(): Buffer { return this.held.subarray(0, this.at); }
}

const ALL_VALUES_STORED = 6;
const LOWER_SPAN = 128;
const UPPER_SPAN = 4096;
const VOXEL_METRES = 0.25;

const floorTo = (v: V3, span: number): V3 => [Math.floor(v[0] / span) * span, Math.floor(v[1] / span) * span, Math.floor(v[2] / span) * span];
const childNumber = (child: V3, parent: V3, childSpan: number, side: number): number =>
  child.reduce((n, c, k) => n * side + (c - parent[k]!) / childSpan, 0);
const inFileOrder = (a: V3, b: V3): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const bytesOf = (values: Float32Array): Uint8Array => new Uint8Array(values.buffer, values.byteOffset, values.byteLength);

type Child = { readonly origin: V3; readonly cell: V3 | undefined };
type Node = { readonly origin: V3; readonly children: Child[] };

function groupedBy(children: readonly Child[], span: number): Node[] {
  const nodes = new Map<string, Node>();
  for (const child of children) {
    const origin = floorTo(child.origin, span);
    const node = nodes.get(origin.join()) ?? { origin, children: [] };
    node.children.push(child);
    nodes.set(origin.join(), node);
  }
  return [...nodes.values()].sort((a, b) => inFileOrder(a.origin, b.origin));
}

function writeInternal(out: Bytes, side: number, childSpan: number, node: Node, tiles: ReadonlySet<Child>): void {
  const size = side ** 3;
  const childMask = new Uint8Array(size / 8);
  const valueMask = new Uint8Array(size / 8);
  const values = new Float32Array(size);
  for (const child of node.children) {
    const n = childNumber(child.origin, node.origin, childSpan, side);
    (tiles.has(child) ? valueMask : childMask)[n >> 3]! |= 1 << (n & 7);
    if (tiles.has(child)) values[n] = CORE_VALUE;
  }
  out.raw(childMask);
  out.raw(valueMask);
  out.u8(ALL_VALUES_STORED);
  out.raw(bytesOf(values));
}

function writeMetadata(out: Bytes, entries: readonly (readonly [string, string, Buffer])[]): void {
  out.u32(entries.length);
  for (const [name, type, value] of entries) {
    out.str(name);
    out.str(type);
    out.u32(value.length);
    out.raw(value);
  }
}

export function vdbFile(p: Plume, part: 'whole' | 'topology' = 'whole'): Buffer {
  const { coarse, kinds } = bricksOf(p);
  const bricks: Child[] = [];
  const tiles = new Set<Child>();
  kinds.forEach((kind, n) => {
    if (kind === EMPTY) return;
    const cell = cellOf(coarse, n);
    const child = { origin: [p.low[0] + cell[0] * SIDE, p.low[1] + cell[1] * SIDE, p.low[2] + cell[2] * SIDE] as const, cell };
    bricks.push(child);
    if (kind === TILE) tiles.add(child);
  });
  bricks.sort((a, b) => inFileOrder(a.origin, b.origin));
  const lowers = groupedBy(bricks, LOWER_SPAN);
  const lowerAt = new Map(lowers.map((l) => [l.origin.join(), l]));
  const uppers = groupedBy(lowers.map((l) => ({ origin: l.origin, cell: undefined })), UPPER_SPAN);
  const leavesInOrder = uppers.flatMap((u) => u.children.flatMap((l) => lowerAt.get(l.origin.join())!.children.filter((b) => !tiles.has(b))));

  const out = new Bytes(1 << 22);
  out.i64(0x56444220);
  out.u32(224);
  out.u32(8);
  out.u32(1);
  out.u8(1);
  out.raw(Buffer.from('6F1C2A3B-4D5E-4F60-8172-93A4B5C6D7E8', 'ascii'));
  writeMetadata(out, [['creator', 'string', Buffer.from('deepbuild #4000 acceptance', 'utf8')]]);
  out.i32(1);
  out.str(p.name);
  out.str('Tree_float_5_4_3');
  out.str('');
  const positions = out.at;
  out.raw(new Uint8Array(24));
  out.setI64(positions, out.at);
  out.u32(0);
  writeMetadata(out, [
    ['class', 'string', Buffer.from('fog volume', 'utf8')],
    ['is_saved_as_half_float', 'bool', Buffer.from([0])],
    ['name', 'string', Buffer.from(p.name, 'utf8')],
  ]);
  out.str('UniformScaleTranslateMap');
  const each = (v: number): V3 => [v, v, v];
  [[12, 3, -7] as const, each(VOXEL_METRES), each(VOXEL_METRES), each(1 / VOXEL_METRES), each(1 / VOXEL_METRES ** 2), each(0.5 / VOXEL_METRES)].forEach((v) => out.vec3d(v));
  out.i32(1);
  out.f32(0);
  out.u32(0);
  out.u32(uppers.length);
  for (const upper of uppers) {
    out.vec3i(upper.origin);
    writeInternal(out, 32, LOWER_SPAN, upper, tiles);
    for (const child of upper.children) {
      const lower = lowerAt.get(child.origin.join())!;
      writeInternal(out, 16, SIDE, lower, tiles);
      for (const brick of lower.children) if (!tiles.has(brick)) out.raw(leafOf(p, brick.cell!).mask);
    }
  }
  out.setI64(positions + 8, out.at);
  const leafRecord = BRICK_VOXELS / 8 + 1 + BRICK_VOXELS * 4;
  out.setI64(positions + 16, out.at + leavesInOrder.length * leafRecord);
  if (part === 'topology') return out.done();
  for (const brick of leavesInOrder) {
    const leaf = leafOf(p, brick.cell!);
    out.raw(leaf.mask);
    out.u8(ALL_VALUES_STORED);
    out.raw(bytesOf(leaf.values));
  }
  return out.done();
}

export type CraftedBrick = { readonly cell: V3; readonly halves: Uint16Array; readonly majorant: readonly [number, number] };

export function sparseHeader(dims: V3, brickCount: number, maxBytes: number): Buffer {
  const head = Buffer.alloc(HEADER_BYTES);
  head.write('VOLSPAR1', 0, 'latin1');
  dims.forEach((d, k) => head.writeUInt16LE(d, 8 + 2 * k));
  head.writeUInt16LE(SIDE, 14);
  head.writeUInt32LE(brickCount, 16);
  head.writeBigUInt64LE(BigInt(maxBytes), 24);
  return head;
}

export function sparseAsset(dims: V3, bricks: readonly CraftedBrick[], maxBytes: number): Buffer {
  const coarse = coarseOf(dims);
  const inPool = [...bricks].sort((a, b) => cellNumber(coarse, a.cell) - cellNumber(coarse, b.cell));
  const mask = Buffer.alloc(maskBytesOf(dims));
  for (const { cell } of inPool) { const n = cellNumber(coarse, cell); mask[n >> 3]! |= 1 << (n & 7); }
  const pool = Buffer.concat(inPool.map(({ halves }) => { const b = Buffer.alloc(BRICK_BYTES); halves.forEach((h, k) => b.writeUInt16LE(h, 2 * k)); return b; }));
  const majorants = Buffer.concat(inPool.map(({ majorant }) => { const b = Buffer.alloc(BOUND_BYTES); majorant.forEach((m, k) => b.writeFloatLE(m, 4 * k)); return b; }));
  return Buffer.concat([sparseHeader(dims, inPool.length, maxBytes), mask, pool, majorants]);
}

export function craftedBrick(cell: V3, value: (x: number, y: number, z: number) => number): CraftedBrick {
  const halves = Uint16Array.from({ length: BRICK_VOXELS }, (_, n) => halfBits(value(n & 7, (n >> 3) & 7, n >> 6)));
  const stored = Array.from(halves, (h) => HALVES[h]!);
  return { cell, halves, majorant: [Math.min(...stored), Math.max(...stored)] };
}

export function packedPlume(p: Plume, maxBytes: number): Buffer {
  const { coarse, kinds } = bricksOf(p);
  const bricks: CraftedBrick[] = [];
  kinds.forEach((kind, n) => {
    if (kind === EMPTY) return;
    const cell = cellOf(coarse, n);
    bricks.push(craftedBrick(cell, (x, y, z) => plumeValue(p, cell[0] * SIDE + x, cell[1] * SIDE + y, cell[2] * SIDE + z)));
  });
  return sparseAsset(p.dims, bricks, maxBytes);
}

type Sparse = { readonly dims: V3; readonly count: number; readonly mask: Uint8Array; readonly halves: Uint16Array; readonly majorants: Float32Array };

function readSparse(asset: Buffer): Sparse | string {
  if (asset.length < HEADER_BYTES || asset.toString('latin1', 0, 8) !== 'VOLSPAR1') return `the asset doesn't start with the VOLSPAR1 header; it starts ${JSON.stringify(asset.toString('latin1', 0, 16))}`;
  const dims: V3 = [asset.readUInt16LE(8), asset.readUInt16LE(10), asset.readUInt16LE(12)];
  if (asset.readUInt16LE(14) !== SIDE) return `the asset's brick_size is ${asset.readUInt16LE(14)}, not 8`;
  const count = asset.readUInt32LE(16);
  if (asset.length !== sparseBytes(dims, count)) return `the asset holds ${asset.length} bytes, and dims ${dims.join(' × ')} with ${count} bricks are ${sparseBytes(dims, count)}`;
  const own = asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.length) as ArrayBuffer;
  const poolAt = HEADER_BYTES + maskBytesOf(dims);
  return {
    dims, count,
    mask: new Uint8Array(own, HEADER_BYTES, maskBytesOf(dims)),
    halves: new Uint16Array(own, poolAt, count * BRICK_VOXELS),
    majorants: new Float32Array(own, poolAt + count * BRICK_BYTES, count * 2),
  };
}

const MOST_LISTED = 12;

export function volumeFailures(asset: Buffer, p: Plume): string[] {
  const read = readSparse(asset);
  if (typeof read === 'string') return [read];
  if (read.dims.join() !== p.dims.join()) return [`the asset's dims are ${read.dims.join(' × ')}, not ${p.dims.join(' × ')}`];
  const { coarse, kinds, count } = bricksOf(p);
  if (read.count !== count) return [`the asset holds ${read.count} bricks, and ${count} hold an occupied voxel`];
  const failures: string[] = [];
  let index = 0;
  for (let n = 0; n < kinds.length && failures.length < MOST_LISTED; n++) {
    const cell = cellOf(coarse, n);
    const marked = ((read.mask[n >> 3]! >> (n & 7)) & 1) === 1;
    if (marked !== (kinds[n] !== EMPTY)) return [...failures, `the occupancy bit of cell (${cell.join(', ')}) is ${marked ? 1 : 0}, and its brick ${marked ? 'holds no occupied voxel' : 'holds occupied voxels'}`];
    if (!marked) continue;
    for (let o = 0; o < BRICK_VOXELS; o++) {
      const x = cell[0] * SIDE + (o & 7);
      const y = cell[1] * SIDE + ((o >> 3) & 7);
      const z = cell[2] * SIDE + (o >> 6);
      const want = plumeValue(p, x, y, z);
      const got = HALVES[read.halves[index * BRICK_VOXELS + o]!]!;
      if (Math.abs(got - want) <= halfSpacing(want) / 2) continue;
      failures.push(`voxel (${x}, ${y}, ${z}) holds ${got}, not ${want} within ${halfSpacing(want) / 2}`);
      if (failures.length >= MOST_LISTED) break;
    }
    index++;
  }
  return failures;
}

export function sizeFailures(bytes: number, dims: V3): string[] {
  const most = 0.2 * denseHalfBytes(dims);
  return bytes < most ? [] : [`the asset is ${bytes} bytes, not under 20% of the dense grid's ${denseHalfBytes(dims)}`];
}

export function majorantFailures(asset: Buffer): string[] {
  const read = readSparse(asset);
  if (typeof read === 'string') return [read];
  const failures: string[] = [];
  for (let b = 0; b < read.count; b++) {
    const voxels = read.halves.subarray(b * BRICK_VOXELS, (b + 1) * BRICK_VOXELS);
    let least = Infinity;
    let most = -Infinity;
    for (const bits of voxels) { least = Math.min(least, HALVES[bits]!); most = Math.max(most, HALVES[bits]!); }
    if (read.majorants[2 * b + 1] !== most) failures.push(`brick ${b} stores the majorant ${read.majorants[2 * b + 1]}, and its greatest voxel is ${most}`);
    if (read.majorants[2 * b] !== least) failures.push(`brick ${b} stores the least value ${read.majorants[2 * b]}, and its least voxel is ${least}`);
  }
  return failures;
}
export const brickCountOf = (asset: Buffer): number => asset.readUInt32LE(16);

export function withZeroedMajorants(asset: Buffer): Buffer {
  const out = Buffer.from(asset);
  out.fill(0, out.length - brickCountOf(asset) * BOUND_BYTES);
  return out;
}

export function withHalf(asset: Buffer, dims: V3, brick: number, voxel: V3, change: (bits: number) => number): Buffer {
  const out = Buffer.from(asset);
  const at = HEADER_BYTES + maskBytesOf(dims) + brick * BRICK_BYTES + 2 * (voxel[0] + SIDE * (voxel[1] + SIDE * voxel[2]));
  out.writeUInt16LE(change(out.readUInt16LE(at)), at);
  return out;
}

export function withMajorant(asset: Buffer, brick: number, most: number): Buffer {
  const out = Buffer.from(asset);
  out.writeFloatLE(most, out.length - (brickCountOf(asset) - brick) * BOUND_BYTES + 4);
  return out;
}

export const CRAFTED_DIMS: V3 = [24, 16, 8];
export const PEAKED = { brick: 2, voxel: [3, 4, 5] as V3, peak: 1.75, beside: [1, 1, 1] as V3 };

export function craftedAsset(maxBytes: number): Buffer {
  const step = (x: number, y: number, z: number): number => (x + 8 * (y + 8 * z)) / 1024;
  const [px, py, pz] = PEAKED.voxel;
  return sparseAsset(CRAFTED_DIMS, [
    craftedBrick([0, 0, 0], (x, y, z) => 0.25 + step(x, y, z)),
    craftedBrick([2, 0, 0], (x, y, z) => -2 + step(x, y, z)),
    craftedBrick([0, 1, 0], (x, y, z) => (x === px && y === py && z === pz ? PEAKED.peak : 1 + step(x, y, z))),
    craftedBrick([2, 1, 0], (x, y, z) => (x + y + z === 21 ? 0.5 : 0)),
  ], maxBytes);
}

export function headerOnlyAsset(maxBytes: number): { asset: Buffer; bytes: number } {
  const dims: V3 = [1024, 1024, 1024];
  const bricks = product(coarseOf(dims));
  return { asset: Buffer.concat([sparseHeader(dims, bricks, maxBytes), Buffer.alloc(maskBytesOf(dims), 0xff)]), bytes: sparseBytes(dims, bricks) };
}

export type Answer = { readonly refused: string } | { readonly grid: Buffer };

function ask(params: JsonObject, file: Buffer, planted?: Planted): Answer {
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'] ?? '', HOME: process.env['HOME'] ?? '' };
  if (planted) env['DEEP_4000_PLANT'] = planted;
  const input = `${JSON.stringify({ params, inputs: { file: file.toString('base64') } })}\n`;
  const run = spawnSync(process.execPath, [TOOL], { cwd: dirname(TOOL), env, input, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 300_000, killSignal: 'SIGKILL' });
  const name = `node ${relative(REPO, TOOL)} ${JSON.stringify(params)}${planted ? ` with DEEP_4000_PLANT=${planted}` : ''}`;
  expect(run.error, `${name} ran: ${run.error?.message}`).toBeUndefined();
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${run.stdout.slice(0, 1000)}; stderr: ${run.stderr.slice(-2000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `${name} writes one line, got: ${run.stdout.slice(0, 1000)}`).toBe(1);
  const reply = JSON.parse(lines[0]!) as { refused?: unknown; outputs?: { grid?: unknown; report?: unknown } };
  if (typeof reply.refused === 'string') return { refused: reply.refused };
  expect([typeof reply.outputs?.grid, typeof reply.outputs?.report], `${name} answers {outputs: {grid, report}} or {refused}: ${lines[0]!.slice(0, 1000)}`).toEqual(['string', 'string']);
  return { grid: Buffer.from(reply.outputs!.grid as string, 'base64') };
}

export const convertToSparse = (file: Buffer, p: Plume, maxBytes: number, planted?: Planted): Answer =>
  ask({ from: 'vdb', grid: p.name, layout: LAYOUT, max_bytes: maxBytes }, file, planted);
export const takeIn = (asset: Buffer, planted?: Planted): Answer => ask({ from: LAYOUT }, asset, planted);

export function assetOf(answer: Answer, what: string): Buffer {
  expect('refused' in answer ? answer.refused : 'converted', `${what} is answered with an asset`).toBe('converted');
  return (answer as { grid: Buffer }).grid;
}

export function acceptedFailures(answer: Answer, asset: Buffer, what: string): string[] {
  if ('refused' in answer) return [`${what} was refused: ${answer.refused}`];
  return answer.grid.equals(asset) ? [] : [`${what} came back as ${answer.grid.length} other bytes`];
}

export function invalidFailures(answer: Answer, what: string): string[] {
  if (!('refused' in answer)) return [`${what} was accepted`];
  return answer.refused.startsWith('volume.sparse_invalid: ') ? [] : [`${what} was refused, but not with volume.sparse_invalid: ${answer.refused}`];
}

export function capFailures(answer: Answer, bytes: number, maxBytes: number, what: string): string[] {
  if (!('refused' in answer)) return [`${what} was accepted`];
  if (!answer.refused.startsWith('volume.sparse_cap: ')) return [`${what} was refused, but not with volume.sparse_cap: ${answer.refused}`];
  const numbers: string[] = answer.refused.match(/\d+/g) ?? [];
  return [bytes, maxBytes].filter((n) => !numbers.includes(String(n))).map((n) => `${what}: the refusal doesn't name ${n} bytes: ${answer.refused}`);
}
