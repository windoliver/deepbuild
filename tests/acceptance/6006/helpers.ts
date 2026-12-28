import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, arr, binOf, blocked, inconclusive, int, isObject, num, obj, presented, putEvidence, runShow, scenario, show, showCall, showSteps, str, useBuilds, useTemp,
  type JsonObject, type JsonValue, type Vec3,
} from '../213/helpers.ts';
import { CARGO_ENV, TARGET } from '../2009/helpers.ts';

export { REPO, arr, binOf, blocked, inconclusive, int, isObject, num, obj, presented, putEvidence, show, showCall, showSteps, str, useBuilds, useTemp, type JsonObject, type JsonValue, type Vec3 };
export { failsNaming, none, rng } from '../213/helpers.ts';

export const TIMEOUT = 3_600_000;
export const LINUX_TIMEOUT = 5 * 3_600_000;
const MIB = 1024 * 1024;

export const AC = {
  1: 'AC1 #6006.a0c4a92c',
  2: 'AC2 #6006.ac68bb5c',
  3: 'AC3 #6006.f8397e0b',
  4: 'AC4 #6006.1b91e6ab',
  5: 'AC5 #6006.def6b027',
  6: 'AC6 #6006.8a1ac9b8',
  7: 'AC7 #6006.e570de39',
} as const;

export const SERVICE = 'light.shade@1';
export const NONE = 0xffffffff;

export type ShowPlanted = 'shade_projects_straight_down' | 'shade_point_as_sun' | 'shade_tests_own_floor_square' | 'shade_answers_from_next_pose' | 'shade_outline_hash_order';
export type GpuPlanted = 'shade_outline_shifted';

export const REQUEST_BYTES = 64;
export const RESULT_BYTES = 6208;
export const MAX_VERTICES = 256;
export const MAX_OUTLINES = 16;
export const REFUSALS = ['none', 'crosses_light', 'area_light', 'not_a_caster', 'too_large'] as const;
export type Refusal = (typeof REFUSALS)[number];

export const requestAt = (s: number, i: number): number => s + 8 + REQUEST_BYTES * i;
export const resultCountAt = (s: number, m: number): number => s + 8 + REQUEST_BYTES * m;
export const resultAt = (s: number, m: number, i: number): number => s + 16 + REQUEST_BYTES * m + RESULT_BYTES * i;
export const blockBytes = (m: number): number => 16 + (REQUEST_BYTES + RESULT_BYTES) * m;

export type Request =
  | { kind: 'lit'; light: number; point: Vec3 }
  | { kind: 'footprint'; light: number; caster: number; receiver: { point: Vec3; normal: Vec3 } };

export const FLOOR: { point: Vec3; normal: Vec3 } = { point: [0, 0, 0], normal: [0, 1, 0] };
export const lit = (light: number, point: Vec3): Request => ({ kind: 'lit', light, point });
export const footprint = (light: number, caster: number, receiver = FLOOR): Request => ({ kind: 'footprint', light, caster, receiver });

export function requestBytes(r: Request): Buffer {
  const b = Buffer.alloc(REQUEST_BYTES);
  b.writeUInt32LE(r.kind === 'lit' ? 0 : 1, 0);
  b.writeUInt32LE(r.light >>> 0, 4);
  b.writeUInt32LE(r.kind === 'lit' ? 0 : r.caster >>> 0, 8);
  const point = r.kind === 'lit' ? r.point : r.receiver.point;
  const normal: Vec3 = r.kind === 'lit' ? [0, 0, 0] : r.receiver.normal;
  point.forEach((v, i) => b.writeDoubleLE(v, 16 + 8 * i));
  normal.forEach((v, i) => b.writeDoubleLE(v, 40 + 8 * i));
  return b;
}

export interface Shade { lit: boolean; litWord: number; by: number; refused: Refusal | number; names: number; area: number; vertices: number; outlines: Vec3[][]; bytes: Buffer }
export function shadeOf(b: Buffer, what: string): Shade {
  expect(b.length, `${what}: a result is ${RESULT_BYTES} bytes`).toBe(RESULT_BYTES);
  const vertices = b.readUInt16LE(24);
  const count = b.readUInt16LE(26);
  expect(vertices, `${what}: at most ${MAX_VERTICES} vertices`).toBeLessThanOrEqual(MAX_VERTICES);
  expect(count, `${what}: at most ${MAX_OUTLINES} outlines`).toBeLessThanOrEqual(MAX_OUTLINES);
  const outlines: Vec3[][] = [];
  let at = 0;
  for (let o = 0; o < count; o++) {
    const n = b.readUInt16LE(32 + 2 * o);
    const ring: Vec3[] = [];
    for (let v = 0; v < n && at < MAX_VERTICES; v++, at++) {
      const p = 64 + 24 * at;
      ring.push([b.readDoubleLE(p), b.readDoubleLE(p + 8), b.readDoubleLE(p + 16)]);
    }
    outlines.push(ring);
  }
  expect(at, `${what}: the outlines' vertex counts add up to vertices`).toBe(vertices);
  const code = b.readUInt32LE(8);
  return {
    lit: b.readUInt32LE(0) === 1, litWord: b.readUInt32LE(0), by: b.readUInt32LE(4), refused: REFUSALS[code] ?? code, names: b.readUInt32LE(12),
    area: b.readDoubleLE(16), vertices, outlines, bytes: b,
  };
}

export interface Block { requests: number; results: Buffer[] }
export function blockOf(hex: string, m: number, what: string): Block {
  const b = Buffer.from(hex, 'hex');
  expect(b.length, `${what}: a services region of max_per_step ${m} holds ${blockBytes(m)} bytes`).toBeGreaterThanOrEqual(blockBytes(m));
  const requests = b.readUInt32LE(0);
  const n = b.readUInt32LE(resultCountAt(0, m));
  const results: Buffer[] = [];
  for (let i = 0; i < Math.min(n, m); i++) results.push(Buffer.from(b.subarray(resultAt(0, m, i), resultAt(0, m, i) + RESULT_BYTES)));
  return { requests, results };
}
export function regionOf(step: JsonObject, item: string, what: string): string {
  const regions = obj(step['regions'], `${what}: step ${String(step['step'])}'s regions`);
  const r = obj(regions[item], `${what}: step ${String(step['step'])}'s regions.${item}`);
  return str(r['services'], `${what}: step ${String(step['step'])}'s regions.${item}.services`);
}
export const answersAt = (steps: JsonObject[], k: number, item: string, m: number, what: string): Shade[] =>
  blockOf(regionOf(steps[k]!, item, what), m, `${what}: step ${k}`).results.map((r, i) => shadeOf(r, `${what}: step ${k}'s answer ${i}`));

export function fnv64Words(b: Buffer): bigint {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i + 8 <= b.length; i += 8) h = ((h ^ b.readBigUInt64LE(i)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return h;
}

export interface Handles { items: Record<string, number>; collections: Record<string, number> }
export function handlesOf(reply: JsonObject | undefined, what: string): Handles {
  expect(reply?.['code'], `${what}: the logic call answers, not refuses: ${show(reply)}`).toBeUndefined();
  const h = obj(reply!['handles'], `${what}: handles`);
  const map = (v: JsonValue | undefined, field: string): Record<string, number> =>
    Object.fromEntries(Object.entries(obj(v, `${what}: handles.${field}`)).map(([k, x]) => [k, int(x, `${what}: handles.${field}.${k}`)]));
  return { items: map(h['items'], 'items'), collections: map(h['collections'], 'collections') };
}
export function handle(h: Handles, id: string, what: string): number {
  expect(h.items[id], `${what}: handles.items names ${id}: ${JSON.stringify(h.items)}`).toBeDefined();
  return h.items[id]!;
}
export function collectionHandle(h: Handles, id: string, what: string): number {
  expect(h.collections[id], `${what}: handles.collections names ${id}: ${JSON.stringify(h.collections)}`).toBeDefined();
  return h.collections[id]!;
}

export const DOC = (n: number): string => `01JB6006D${String(n).padStart(17, '0')}`;
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6006 acceptance tests.' };

export interface LogicItem { program: { bytes: Buffer }; params: JsonObject }
export interface MeshAsset { name: string; bytes: Buffer }
export function sceneDoc(evidence: string, o: { title: string; span: string; logic: Record<string, LogicItem>; items: Record<string, JsonObject>; extra?: JsonObject; meshes?: MeshAsset[] }): JsonObject {
  const items: JsonObject = {};
  const assets: JsonObject = {};
  let order = 0;
  const add = (id: string, item: JsonObject): void => { items[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item }; };
  add('cam', { kind: 'camera@1', params: { projection: 'perspective', position: [2, 10, 12], target: [2, 0, 0], fov: 50 } });
  for (const [id, item] of Object.entries(o.items)) add(id, item);
  for (const m of o.meshes ?? []) assets[m.name] = { sha256: putEvidence(evidence, m.bytes), license: LICENSE };
  for (const [id, l] of Object.entries(o.logic)) {
    const sha = putEvidence(evidence, l.program.bytes);
    add(id, { kind: 'logic@1', params: { program: sha, step_rate: 60, ...l.params } });
    assets[`${id}_program`] = { sha256: sha, license: LICENSE };
  }
  return {
    format: 1, profile: 'scene', title: o.title, description: `${o.title}: a #6006 acceptance fixture.`, size: [640, 360], camera: 'cam', seed: 6006,
    transport: { span: o.span, frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', logic: '^1' } }, ...(o.extra ?? {}), items, assets,
  };
}
export const shadeParams = (m: number, writes: JsonObject): JsonObject => ({ services: { [SERVICE]: { max_per_step: m } }, writes, budget: { fuel: 10_000_000 } });

export interface LogicCall { seeks?: number[]; regions?: boolean }
export const logicCall = (doc: string, steps: number, o: LogicCall = {}): JsonObject => ({
  call: 'logic', doc, steps, ...(o.seeks ? { seeks: o.seeks.map((to) => ({ to })) } : {}), ...(o.regions ? { regions: true } : {}),
});
export function scenarioOf(evidence: string, docs: string[], calls: JsonObject[], planted?: ShowPlanted): JsonObject {
  return { ...scenario(evidence, docs, calls), ...(planted ? { planted } : {}) };
}
export function played(bin: string, evidence: string, doc: string, document: JsonObject, steps: number, what: string, o: LogicCall & { planted?: ShowPlanted } = {}): { steps: JsonObject[]; reply: JsonObject } {
  const [shown, ran] = runShow(bin, scenarioOf(evidence, [doc], [showCall(doc, document), logicCall(doc, steps, o)], o.planted), what);
  presented(shown, what);
  return { steps: showSteps(ran, steps, what), reply: ran! };
}
export function probeHandles(bin: string, evidence: string, document: JsonObject, what: string): Handles {
  const doc = DOC(99);
  const [shown, ran] = runShow(bin, scenarioOf(evidence, [doc], [showCall(doc, document), logicCall(doc, 1)]), `${what}: the handle probe`);
  presented(shown, `${what}: the handle probe`);
  return handlesOf(ran, `${what}: the handle probe`);
}

export function requireMacArm64(what: string): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`${what} needs the macOS arm64 host; this is ${process.platform}/${process.arch}`);
}
export function requireMetal(what: string): void {
  if (process.platform !== 'darwin') inconclusive(`${what} draws on macOS's Metal device; this is ${process.platform}`);
}

const LANE = join(TARGET, 'acceptance-6006-linux');
interface Out { status: number | null; stdout: string; stderr: string; timedOut: boolean }
function docker(args: string[], input: string | undefined, timeoutMs: number): Out {
  const run = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: timeoutMs, killSignal: 'SIGKILL', ...(input !== undefined ? { input } : {}) });
  const timedOut = (run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  if (run.error && !timedOut) return { status: null, stdout: '', stderr: run.error.message, timedOut };
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.stderr ?? '', timedOut };
}
function laneImage(): string {
  const pin = obj(JSON.parse(readFileSync(join(REPO, 'scripts', 'lane-x86.json'), 'utf8')) as JsonValue, 'scripts/lane-x86.json');
  const ref = `${str(pin['image'], 'the lane image')}@${str(pin['digest'], 'the lane digest')}`;
  const info = docker(['info', '--format', '{{.ServerVersion}}'], undefined, 30_000);
  if (info.status !== 0) blocked(`Docker is unreachable (docker info: ${info.stderr.trim().split('\n').slice(-1)[0] ?? ''}); Linux x86_64 runs in the lane's linux/amd64 image`);
  const arch = docker(['image', 'inspect', '--platform', 'linux/amd64', '--format', '{{.Architecture}}', ref], undefined, 30_000);
  if (arch.status !== 0 || arch.stdout.trim() !== 'amd64') blocked(`Docker has no linux/amd64 image of the lane's ${ref} here and this suite pulls nothing: run docker pull --platform linux/amd64 ${ref}`);
  return ref;
}
const channel = (): string => /channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1] ?? 'stable';
let linuxBuilt: string | undefined;
function linuxShow(ref: string): void {
  if (linuxBuilt === undefined) {
    for (const d of ['target', 'registry', 'git']) mkdirSync(join(LANE, d), { recursive: true });
    const r = docker([
      'run', '--rm', '--pull', 'never', '--platform', 'linux/amd64',
      '-v', `${REPO}:/src:ro`, '-v', `${join(LANE, 'target')}:/target`, '-v', `${join(LANE, 'registry')}:/usr/local/cargo/registry`, '-v', `${join(LANE, 'git')}:/usr/local/cargo/git`,
      '-w', '/src', '-e', 'CARGO_TARGET_DIR=/target', '-e', `RUSTUP_TOOLCHAIN=${channel()}`,
      '-e', `CARGO_INCREMENTAL=${CARGO_ENV['CARGO_INCREMENTAL'] ?? '0'}`, '-e', `CARGO_PROFILE_DEV_DEBUG=${CARGO_ENV['CARGO_PROFILE_DEV_DEBUG'] ?? '0'}`,
      ref, 'cargo', 'build', '--locked', '-p', 'deep-show', '--bin', 'deep-show',
    ], undefined, LINUX_TIMEOUT - 1_800_000);
    linuxBuilt = r.status === 0 ? '' : `cargo build --locked -p deep-show --bin deep-show in the lane's linux/amd64 image ${r.timedOut ? 'timed out' : 'failed'}:\n${r.stderr.slice(-4000)}`;
  }
  expect(linuxBuilt, 'deep-show builds for Linux x86_64').toBe('');
}
export function showOnLinux(sc: JsonObject, evidence: string, what: string): JsonObject[] {
  const ref = laneImage();
  linuxShow(ref);
  const input = `${JSON.stringify({ ...sc, evidence: '/evidence' })}\n`;
  const r = docker(['run', '--rm', '-i', '--pull', 'never', '--platform', 'linux/amd64', '--network', 'none', '-v', `${REPO}:/src:ro`, '-v', `${join(LANE, 'target')}:/target:ro`, '-v', `${evidence}:/evidence`, '-w', '/src', ref, 'sh', '-c', 'uname -m >&2 && exec /target/debug/deep-show run'], input, 1_800_000);
  expect(r.timedOut ? 'timed out' : '', `${what}: deep-show on linux/amd64 finished in time`).toBe('');
  expect(r.stderr.split('\n')[0], `${what}: the container runs x86_64`).toBe('x86_64');
  expect(r.status, `${what}: deep-show run exits 0 on linux/amd64; stderr: ${r.stderr.slice(-1500)}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run answers ok: ${show(out)}`).toBe(true);
  return arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: GpuPlanted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  if (r.error && !timedOut) throw Error(`${name}: ${r.error.message}`);
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(r.status, `${name} exited 0; stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered ok: ${show(answer)}`).toBe(true);
  return arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
}

export type XZ = [number, number];
export function projectAlong(p: Vec3, d: Vec3): XZ {
  const t = p[1] / d[1];
  return [p[0] - d[0] * t, p[2] - d[2] * t];
}
export function projectFrom(p: Vec3, light: Vec3): XZ {
  const s = light[1] / (light[1] - p[1]);
  return [light[0] + (p[0] - light[0]) * s, light[2] + (p[2] - light[2]) * s];
}
export function corners(size: Vec3, pos: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) out.push([pos[0] + sx * size[0], pos[1] + sy * size[1], pos[2] + sz * size[2]]);
  return out;
}
export function hull(points: XZ[]): XZ[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: XZ, a: XZ, b: XZ): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: XZ[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop(); lower.push(q); }
  const upper: XZ[] = [];
  for (const q of [...p].reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop(); upper.push(q); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
export function inside(poly: XZ[], q: XZ): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i]!; const [xj, zj] = poly[j]!;
    if ((zi > q[1]) !== (zj > q[1]) && q[0] < ((xj - xi) * (q[1] - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
export function edgeDistance(poly: XZ[], q: XZ): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j]!; const b = poly[i]!;
    const dx = b[0] - a[0]; const dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dz));
  }
  return best;
}
export function rotate(rot: Vec3, v: Vec3): Vec3 {
  const [ax, ay, az] = rot.map((d) => (d * Math.PI) / 180) as Vec3;
  const x1: Vec3 = [v[0], v[1] * Math.cos(ax) - v[2] * Math.sin(ax), v[1] * Math.sin(ax) + v[2] * Math.cos(ax)];
  const y1: Vec3 = [x1[0] * Math.cos(ay) + x1[2] * Math.sin(ay), x1[1], -x1[0] * Math.sin(ay) + x1[2] * Math.cos(ay)];
  return [y1[0] * Math.cos(az) - y1[1] * Math.sin(az), y1[0] * Math.sin(az) + y1[1] * Math.cos(az), y1[2]];
}
export const sunRays = (rot: Vec3): Vec3 => rotate(rot, [0, 0, -1]);

export interface Extent { x0: number; x1: number; z0: number; z1: number }
export function extentOf(s: Shade): Extent {
  const all = s.outlines.flat();
  return { x0: Math.min(...all.map((p) => p[0])), x1: Math.max(...all.map((p) => p[0])), z0: Math.min(...all.map((p) => p[2])), z1: Math.max(...all.map((p) => p[2])) };
}
export function rectangleFailures(s: Shade, want: Extent & { area: number }, tol: number, what: string): string[] {
  const out: string[] = [];
  if (s.refused !== 'none') return [`${what}: refused ${String(s.refused)}, want an outline of area ${want.area.toFixed(3)} m²`];
  if (s.vertices === 0) return [`${what}: no outline, want area ${want.area.toFixed(3)} m²`];
  const e = extentOf(s);
  if (Math.abs(s.area - want.area) > tol) out.push(`${what}: area ${s.area.toFixed(6)} m², want ${want.area.toFixed(6)} m²`);
  for (const k of ['x0', 'x1', 'z0', 'z1'] as const) if (Math.abs(e[k] - want[k]) > tol) out.push(`${what}: area ${s.area.toFixed(3)} m², outline ${k[0]} from ${e.x0.toFixed(6)}…${e.x1.toFixed(6)} (x) ${e.z0.toFixed(6)}…${e.z1.toFixed(6)} (z), want ${k} = ${want[k].toFixed(6)}`);
  for (const p of s.outlines.flat()) {
    if (Math.abs(p[1]) > tol) out.push(`${what}: a vertex ${JSON.stringify(p)} is off the floor y = 0`);
    const onEdge = [Math.abs(p[0] - want.x0), Math.abs(p[0] - want.x1), Math.abs(p[2] - want.z0), Math.abs(p[2] - want.z1)].some((d) => d <= tol);
    if (!onEdge) out.push(`${what}: a vertex ${JSON.stringify(p)} lies inside the rectangle, not on its edge`);
  }
  return out;
}
export const shaOf = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
