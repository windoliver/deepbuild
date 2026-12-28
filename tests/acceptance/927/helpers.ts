import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import { REPO, TIMEOUT, physicsBin, type JsonObject, type JsonValue } from '../2009/helpers.ts';
import { readNav, type Nav } from '../271/graph.ts';
import { outputsOf, runTool } from '../272/helpers.ts';
import { gridParams } from '../272/level.ts';

export { TIMEOUT, prebuild } from '../2009/helpers.ts';
export type { JsonObject, JsonValue };

export const AC = {
  1: '#927.0285ff6b', 2: '#927.b0c0473e', 3: '#927.659b562f', 4: '#927.6a12698f', 5: '#927.248df7be', 6: '#927.e0f0b5de', 7: '#927.4e31d4c8',
} as const;

export const PLANT_ENV = 'DEEP_927_PLANT';
export type Plant = 'part_from_lod1' | 'decompose_thread_order' | 'box_axis_aligned' | 'inset_declared_zero';
export type V3 = [number, number, number];
export type Tri = [number, number, number];

export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function physicsOn(calls: JsonObject[], plant?: Plant): JsonObject[] {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env[PLANT_ENV];
  if (plant) env[PLANT_ENV] = plant;
  const what = `deep-physics${plant ? ` with ${PLANT_ENV}=${plant}` : ''}`;
  const run = spawnSync(physicsBin(), [], { cwd: REPO, env, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  expect((run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ? 'timed out' : '', `${what} finished in time`).toBe('');
  expect(run.status, `${what} exits 0; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one reply per call`).toBe(calls.length);
  return lines.map((l) => JSON.parse(l) as JsonObject);
}

export interface Scened { scene: JsonObject; world: string }
export const builtShapesCall = (s: Scened, extra: JsonObject = {}): JsonObject => ({ call: 'built_shapes', scene: s.scene, world: s.world, ...extra });
export const checkCall = (s: Scened): JsonObject => ({ call: 'check', scene: s.scene, world: s.world });
export const agreeCall = (s: Scened, shapes: string[], grid = 64): JsonObject => ({ call: 'agree', scene: s.scene, world: s.world, shapes, grid });
export const bakeKeyCall = (s: Scened): JsonObject => ({ call: 'bake', scene: s.scene, world: s.world, steps: 1 });

export interface Built { raw: JsonObject; world: JsonObject; shapes: Record<string, JsonObject> }
export function builtOf(reply: JsonObject | undefined, what: string): Built {
  expect(reply?.['ok'], `${what}: built_shapes answers ok: true: ${show(reply)}`).toBe(true);
  expect(isObject(reply!['world']), `${what}: built_shapes answers the world with its built shapes inline: ${show(reply)}`).toBe(true);
  expect(isObject(reply!['shapes']), `${what}: built_shapes answers each built shape under shapes: ${show(reply)}`).toBe(true);
  return { raw: reply!, world: reply!['world'] as JsonObject, shapes: reply!['shapes'] as Record<string, JsonObject> };
}
export function builtShape(b: Built, id: string, kind: string, what: string): JsonObject {
  const s = b.shapes[id];
  expect(s?.['kind'], `${what}: the built shape ${id} is a ${kind}: ${show(s)}`).toBe(kind);
  expect(String(s!['source'] ?? ''), `${what}: the built shape ${id} carries its source's content hash`).toMatch(/^[0-9a-f]{64}$/);
  return s!;
}

export const v3s = (v: JsonValue | undefined, what: string): V3[] => {
  expect(Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length === 3 && p.every((x) => typeof x === 'number')), `${what} is a list of [x, y, z]: ${show(v, 300)}`).toBe(true);
  return v as V3[];
};
export const f32Bytes = (xs: readonly number[]): Buffer => Buffer.from(Float32Array.from(xs).buffer);
export const u32Bytes = (xs: readonly number[]): Buffer => Buffer.from(Uint32Array.from(xs).buffer);

export interface Hulls { children: V3[][]; bytes: Buffer }
export function hullsOf(s: JsonObject, what: string): Hulls {
  expect(s['kind'], `${what} is a compound of hulls: ${show(s, 400)}`).toBe('compound');
  const kids = Array.isArray(s['children']) ? (s['children'] as JsonObject[]) : [];
  const children = kids.map((c, i) => {
    expect(c['kind'], `${what}: child ${i} is a convex hull`).toBe('convex');
    return v3s(c['points'], `${what}: child ${i}'s points`);
  });
  return { children, bytes: Buffer.concat(children.map((ps) => Buffer.concat([u32Bytes([ps.length]), f32Bytes(ps.flat())]))) };
}

export interface Issue { code: string; severity: string; path: string; raw: JsonObject }
export function errorsOf(reply: JsonObject | undefined, what: string): Issue[] {
  expect(reply?.['ok'], `${what}: the check ran: ${show(reply)}`).toBe(true);
  const list = Array.isArray(reply!['issues']) ? (reply!['issues'] as JsonObject[]) : [];
  return list.filter((i) => i['severity'] === 'error').map((i) => ({ code: String(i['code'] ?? ''), severity: 'error', path: String(i['path'] ?? ''), raw: i }));
}
export function refusalNaming(errors: Issue[], names: readonly string[], what: string): void {
  expect(errors.length, `${what} is refused at check with an error issue`).toBeGreaterThan(0);
  const named = errors.filter((e) => names.every((n) => JSON.stringify(e.raw).includes(n)));
  expect(named.map((e) => e.raw), `${what}: one error issue names ${names.join(', ')}; the errors were ${show(errors.map((e) => e.raw))}`).not.toEqual([]);
}

export interface Agreed { verdict: string; failures: JsonObject[]; rays: number; raw: JsonObject }
export function agreedOf(reply: JsonObject | undefined, what: string): Agreed {
  expect(reply?.['ok'], `${what}: physics.agree ran: ${show(reply)}`).toBe(true);
  expect(reply!['kind'], `${what}: the reply is physics.agree's`).toBe('physics.agree');
  const result = (reply!['result'] ?? {}) as JsonObject;
  return { verdict: String(reply!['verdict']), failures: Array.isArray(reply!['failures']) ? (reply!['failures'] as JsonObject[]) : [], rays: Number(result['rays']), raw: reply! };
}
export const GRID_RAYS = 5 * 64 * 64;
export function agreePasses(a: Agreed, what: string): void {
  expect([a.verdict, a.failures], `${what}: physics.agree passes with no failure: ${show(a.raw)}`).toEqual(['PASS', []]);
  expect(a.rays, `${what}: physics.agree cast a 64 × 64 grid down and four slanted ones`).toBe(GRID_RAYS);
}
export function agreeFailsNaming(a: Agreed, shape: string, what: string, gapAtLeast = 0.001): JsonObject {
  expect(a.verdict, `${what}: physics.agree fails: ${show(a.raw)}`).toBe('FAIL');
  const named = a.failures.find((f) => f['shape'] === shape && f['ray'] !== undefined && f['ray'] !== null && typeof f['gap'] === 'number' && (f['gap'] as number) >= gapAtLeast);
  expect(named, `${what}: a failure names the shape ${shape}, a ray and a gap of at least ${gapAtLeast} m: ${show(a.failures.slice(0, 5))}`).toBeDefined();
  return named!;
}

export async function bakeGraph(from: JsonObject, entry?: string): Promise<{ graph: Nav; shapes: Buffer | undefined }> {
  const params = gridParams({ shapes: true });
  if (entry) {
    const a = await runTool(params, from, undefined, entry);
    expect(a.refused, `the navigate tool at ${entry} bakes the world`).toBeNull();
    return { graph: readNav(a.outputs['graph']!), shapes: a.outputs['shapes'] };
  }
  const out = await outputsOf(params, from);
  return { graph: readNav(out['graph']!), shapes: out['shapes'] };
}

export const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
export const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

export function rayHit(from: V3, dir: V3, positions: readonly V3[], tris: readonly Tri[]): number | null {
  let best: number | null = null;
  for (const [i, j, k] of tris) {
    const a = positions[i]!, e1 = sub(positions[j]!, a), e2 = sub(positions[k]!, a);
    const p = cross(dir, e2);
    const det = dot(e1, p);
    if (Math.abs(det) < 1e-15) continue;
    const s = sub(from, a);
    const u = dot(s, p) / det;
    if (u < -1e-12 || u > 1 + 1e-12) continue;
    const q = cross(s, e1);
    const v = dot(dir, q) / det;
    if (v < -1e-12 || u + v > 1 + 1e-12) continue;
    const t = dot(e2, q) / det;
    if (t >= 0 && (best === null || t < best)) best = t;
  }
  return best;
}

function closestOnTriangle(p: V3, a: V3, b: V3, c: V3): V3 {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}
export function distanceToMesh(p: V3, positions: readonly V3[], tris: readonly Tri[]): number {
  let best = Infinity;
  for (const [i, j, k] of tris) best = Math.min(best, Math.hypot(...sub(p, closestOnTriangle(p, positions[i]!, positions[j]!, positions[k]!))));
  return best;
}

export function rotate(q: readonly number[], v: readonly number[]): V3 {
  const [x, y, z, w] = q as [number, number, number, number];
  const t = [2 * (y * v[2]! - z * v[1]!), 2 * (z * v[0]! - x * v[2]!), 2 * (x * v[1]! - y * v[0]!)];
  return [v[0]! + w * t[0]! + (y * t[2]! - z * t[1]!), v[1]! + w * t[1]! + (z * t[0]! - x * t[2]!), v[2]! + w * t[2]! + (x * t[1]! - y * t[0]!)];
}
