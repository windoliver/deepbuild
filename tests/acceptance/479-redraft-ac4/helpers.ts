import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const TOOL = join(REPO, 'packages', 'jobs', 'import', 'vdb', 'vdb.mjs');

export const AC4 = 'AC4 #479.12633b46';

export type Planted = 'vdb_ignores_transform';

export const SPHERE = { grid: 'density', radius: 16, voxel: 0.25, translation: [12, 3, -7] as V3 };

export function sphereValue(i: number, j: number, k: number): number {
  const r = Math.hypot(i, j, k);
  return Math.min(1, Math.max(0, (SPHERE.radius - r) / 2 + 0.5));
}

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

class Bytes {
  buf = Buffer.alloc(1 << 22);
  at = 0;
  room(n: number): void {
    if (this.at + n <= this.buf.length) return;
    const next = Buffer.alloc(Math.max(this.buf.length * 2, this.at + n));
    this.buf.copy(next, 0, 0, this.at);
    this.buf = next;
  }
  u8(v: number): void { this.room(1); this.buf.writeUInt8(v, this.at); this.at += 1; }
  i32(v: number): void { this.room(4); this.buf.writeInt32LE(v, this.at); this.at += 4; }
  u32(v: number): void { this.room(4); this.buf.writeUInt32LE(v, this.at); this.at += 4; }
  i64(v: number): void { this.room(8); this.buf.writeBigInt64LE(BigInt(v), this.at); this.at += 8; }
  f32(v: number): void { this.room(4); this.buf.writeFloatLE(v, this.at); this.at += 4; }
  f64(v: number): void { this.room(8); this.buf.writeDoubleLE(v, this.at); this.at += 8; }
  vec3d(v: V3): void { for (const c of v) this.f64(c); }
  vec3i(v: V3): void { for (const c of v) this.i32(c); }
  str(s: string): void { const b = Buffer.from(s, 'utf8'); this.u32(b.length); this.raw(b); }
  raw(b: Uint8Array): void { this.room(b.length); this.buf.set(b, this.at); this.at += b.length; }
  zeros(n: number): void { this.room(n); this.buf.fill(0, this.at, this.at + n); this.at += n; }
  patchI64(at: number, v: number): void { this.buf.writeBigInt64LE(BigInt(v), at); }
  done(): Buffer { return Buffer.from(this.buf.subarray(0, this.at)); }
}

type Leaf = { origin: V3; mask: Uint8Array; values: Float32Array };
type Lower = { origin: V3; leaves: Map<number, Leaf> };
type Upper = { origin: V3; lowers: Map<number, Lower> };

const LEAF_DIM = 8;
const LOWER_DIM = 128;
const UPPER_DIM = 4096;
const LOWER_SIZE = 16 ** 3;
const UPPER_SIZE = 32 ** 3;
const NO_MASK_AND_ALL_VALS = 6;

const at = (v: V3, dim: number): V3 => [v[0] & ~(dim - 1), v[1] & ~(dim - 1), v[2] & ~(dim - 1)];
const keyOf = (v: V3): string => v.join(',');
const leafOffset = (v: V3): number => ((v[0] & 7) << 6) | ((v[1] & 7) << 3) | (v[2] & 7);
const lowerChildOffset = (leaf: V3): number => (((leaf[0] & 127) >> 3) << 8) | (((leaf[1] & 127) >> 3) << 4) | ((leaf[2] & 127) >> 3);
const upperChildOffset = (lower: V3): number => (((lower[0] & 4095) >> 7) << 10) | (((lower[1] & 4095) >> 7) << 5) | ((lower[2] & 4095) >> 7);
const setBit = (mask: Uint8Array, n: number): void => { mask[n >> 3]! |= 1 << (n & 7); };
const byOrigin = (a: { origin: V3 }, b: { origin: V3 }): number => a.origin[0] - b.origin[0] || a.origin[1] - b.origin[1] || a.origin[2] - b.origin[2];
const inOrder = <T>(m: Map<number, T>): T[] => [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);

function sphereTree(): { uppers: Upper[]; bboxMin: V3; bboxMax: V3; activeCount: number } {
  const uppers = new Map<string, Upper>();
  const bboxMin: V3 = [Infinity, Infinity, Infinity];
  const bboxMax: V3 = [-Infinity, -Infinity, -Infinity];
  let activeCount = 0;
  const reach = SPHERE.radius + 2;
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
    const value = sphereValue(i, j, k);
    if (value <= 0) continue;
    const ijk: V3 = [i, j, k];
    const upperOrigin = at(ijk, UPPER_DIM);
    const lowerOrigin = at(ijk, LOWER_DIM);
    const leafOrigin = at(ijk, LEAF_DIM);
    let upper = uppers.get(keyOf(upperOrigin));
    if (!upper) { upper = { origin: upperOrigin, lowers: new Map() }; uppers.set(keyOf(upperOrigin), upper); }
    const lo = upperChildOffset(lowerOrigin);
    let lower = upper.lowers.get(lo);
    if (!lower) { lower = { origin: lowerOrigin, leaves: new Map() }; upper.lowers.set(lo, lower); }
    const le = lowerChildOffset(leafOrigin);
    let leaf = lower.leaves.get(le);
    if (!leaf) { leaf = { origin: leafOrigin, mask: new Uint8Array(64), values: new Float32Array(512) }; lower.leaves.set(le, leaf); }
    const n = leafOffset(ijk);
    setBit(leaf.mask, n);
    leaf.values[n] = value;
    activeCount++;
    for (let a = 0; a < 3; a++) { bboxMin[a] = Math.min(bboxMin[a]!, ijk[a]!); bboxMax[a] = Math.max(bboxMax[a]!, ijk[a]!); }
  }
  return { uppers: [...uppers.values()].sort(byOrigin), bboxMin, bboxMax, activeCount };
}

function internalTopology(out: Bytes, size: number, childOffsets: number[]): void {
  const childMask = new Uint8Array(size / 8);
  for (const n of childOffsets) setBit(childMask, n);
  out.raw(childMask);
  out.zeros(size / 8);
  out.u8(NO_MASK_AND_ALL_VALS);
  out.zeros(size * 4);
}

function leafBuffer(out: Bytes, leaf: Leaf): void {
  out.raw(leaf.mask);
  out.u8(NO_MASK_AND_ALL_VALS);
  out.raw(new Uint8Array(leaf.values.buffer, leaf.values.byteOffset, leaf.values.byteLength));
}

function metadata(out: Bytes, entries: [string, string, (o: Bytes) => void][]): void {
  out.u32(entries.length);
  for (const [name, type, write] of [...entries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    out.str(name);
    out.str(type);
    const value = new Bytes();
    write(value);
    out.u32(value.at);
    out.raw(value.done());
  }
}

export function vdbSphere(): Buffer {
  const { uppers, bboxMin, bboxMax, activeCount } = sphereTree();
  const out = new Bytes();
  out.i64(0x56444220);
  out.u32(224);
  out.u32(8);
  out.u32(1);
  out.u8(1);
  out.raw(Buffer.from('6F1C2A3B-4D5E-4F60-8172-93A4B5C6D7E8', 'ascii'));
  metadata(out, [['creator', 'string', (o) => o.raw(Buffer.from('deepbuild #479 acceptance', 'utf8'))]]);
  out.i32(1);
  out.str(SPHERE.grid);
  out.str('Tree_float_5_4_3');
  out.str('');
  const streamPos = out.at;
  out.zeros(24);
  const gridPos = out.at;
  out.u32(0);
  metadata(out, [
    ['class', 'string', (o) => o.raw(Buffer.from('fog volume', 'utf8'))],
    ['file_bbox_max', 'vec3i', (o) => o.vec3i(bboxMax)],
    ['file_bbox_min', 'vec3i', (o) => o.vec3i(bboxMin)],
    ['file_compression', 'string', (o) => o.raw(Buffer.from('none', 'utf8'))],
    ['file_voxel_count', 'int64', (o) => o.i64(activeCount)],
    ['is_saved_as_half_float', 'bool', (o) => o.u8(0)],
    ['name', 'string', (o) => o.raw(Buffer.from(SPHERE.grid, 'utf8'))],
  ]);
  const s = SPHERE.voxel;
  out.str('UniformScaleTranslateMap');
  out.vec3d(SPHERE.translation);
  out.vec3d([s, s, s]);
  out.vec3d([s, s, s]);
  out.vec3d([1 / s, 1 / s, 1 / s]);
  out.vec3d([1 / (s * s), 1 / (s * s), 1 / (s * s)]);
  out.vec3d([1 / (2 * s), 1 / (2 * s), 1 / (2 * s)]);
  out.i32(1);
  out.f32(0);
  out.u32(0);
  out.u32(uppers.length);
  for (const upper of uppers) {
    out.vec3i(upper.origin);
    internalTopology(out, UPPER_SIZE, [...upper.lowers.keys()]);
    for (const lower of inOrder(upper.lowers)) {
      internalTopology(out, LOWER_SIZE, [...lower.leaves.keys()]);
      for (const leaf of inOrder(lower.leaves)) out.raw(leaf.mask);
    }
  }
  const blockPos = out.at;
  for (const upper of uppers) for (const lower of inOrder(upper.lowers)) for (const leaf of inOrder(lower.leaves)) leafBuffer(out, leaf);
  const endPos = out.at;
  out.patchI64(streamPos, gridPos);
  out.patchI64(streamPos + 8, blockPos);
  out.patchI64(streamPos + 16, endPos);
  return out.done();
}

export type Converted = { refused: string } | { grid: Buffer; report: JsonObject };

export function convertVdb(file: Buffer, grid: string, planted?: Planted): Converted {
  const shown = relative(REPO, TOOL);
  expect(existsSync(TOOL), `the OpenVDB convert ${shown} exists`).toBe(true);
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'] ?? '', HOME: process.env['HOME'] ?? '' };
  if (planted) env['DEEP_479_PLANT'] = planted;
  const request = { params: { from: 'vdb', grid }, inputs: { file: file.toString('base64') } };
  const run = spawnSync(process.execPath, [TOOL], { cwd: dirname(TOOL), env, input: `${JSON.stringify(request)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 300_000, killSignal: 'SIGKILL' });
  const name = `node ${shown}${planted ? ` with DEEP_479_PLANT=${planted}` : ''}`;
  expect(run.error, `${name} ran: ${run.error?.message}`).toBeUndefined();
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `${name} writes one line, got: ${run.stdout.slice(0, 1500)}`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(typeof answer === 'object' && answer !== null && !Array.isArray(answer), `${name} answers with an object: ${lines[0]!.slice(0, 1500)}`).toBe(true);
  const reply = answer as JsonObject;
  if (typeof reply['refused'] === 'string') return { refused: reply['refused'] };
  const outputs = reply['outputs'] as JsonObject | undefined;
  expect(typeof outputs?.['grid'] === 'string' && typeof outputs['report'] === 'string', `${name} answers {outputs: {grid, report}} or {refused}: ${lines[0]!.slice(0, 1500)}`).toBe(true);
  const report = JSON.parse(Buffer.from(outputs!['report'] as string, 'base64').toString('utf8')) as JsonValue;
  expect(typeof report === 'object' && report !== null && !Array.isArray(report), `${name}'s report is a JSON object`).toBe(true);
  return { grid: Buffer.from(outputs!['grid'] as string, 'base64'), report: report as JsonObject };
}

const isV3 = (v: JsonValue | undefined): v is V3 => Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number' && Number.isFinite(c));

export function sphereFailures(planted?: Planted): string[] {
  const g = SPHERE.grid;
  const converted = convertVdb(vdbSphere(), g, planted);
  if ('refused' in converted) return [`grid ${g}: the convert refused the file: ${converted.refused}`];
  const { grid, report } = converted;
  const { dims, size, center, dtype } = report;
  if (report['grid'] !== g) return [`grid ${g}: the report names grid ${JSON.stringify(report['grid'])}`];
  if (dtype !== 'f32') return [`grid ${g}: the report's dtype is ${JSON.stringify(dtype)}, not f32`];
  if (!isV3(dims) || !dims.every((d) => Number.isInteger(d) && d > 0)) return [`grid ${g}: the report's dims ${JSON.stringify(dims)} are not three positive integers`];
  if (!isV3(size) || !isV3(center)) return [`grid ${g}: the report's size ${JSON.stringify(size)} or center ${JSON.stringify(center)} is not three numbers`];
  const [nx, ny, nz] = dims;
  if (grid.length !== nx * ny * nz * 4) return [`grid ${g}: the dense grid holds ${grid.length} bytes, not ${nx} × ${ny} × ${nz} f32 values`];
  let count = 0;
  const sum: V3 = [0, 0, 0];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (grid.readFloatLE(4 * (i + nx * (j + ny * k))) <= 0.5) continue;
    count++;
    const ijk: V3 = [i, j, k];
    for (let a = 0; a < 3; a++) sum[a]! += center[a]! + ((ijk[a]! + 0.5) / dims[a]! - 0.5) * size[a]!;
  }
  const failures: string[] = [];
  const expected = (4 / 3) * Math.PI * SPHERE.radius ** 3;
  if (Math.abs(count - expected) > 0.01 * expected) failures.push(`grid ${g}: ${count} voxels lie above 0.5, not within 1% of 4/3·π·16³ = ${expected.toFixed(1)}`);
  if (count === 0) return failures;
  const mean = sum.map((c) => c / count) as V3;
  const off = Math.hypot(...mean.map((c, a) => c - SPHERE.translation[a]!));
  if (!(off <= SPHERE.voxel / 2)) failures.push(`grid ${g}: the centre of the voxels above 0.5 is (${mean.map((c) => c.toFixed(4)).join(', ')}) m, ${off.toFixed(4)} m from the grid transform's world position (${SPHERE.translation.join(', ')}), more than half a voxel (${SPHERE.voxel / 2} m)`);
  return failures;
}
