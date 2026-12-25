import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import {
  REPO, arr, fmt, frameAt, inconclusive, linearOf, num, obj, patchMean, runWithRays, str, type JsonObject, type JsonValue, type Linear,
} from '../476/helpers.ts';
import { project, type Pinhole, type V3 } from '../448/helpers.ts';

export const AC = {
  1: 'AC1 #477.81ef88eb',
  2: 'AC2 #477.5a8adadd',
  3: 'AC3 #477.9135372a',
  4: 'AC4 #477.3ff30c33',
  5: 'AC5 #477.63eb752b',
  6: 'AC6 #477.5d78c9bd',
  7: 'AC7 #477.9399d412',
  8: 'AC8 #477.2e6a79cf',
} as const;

export const PASS = {
  rebuild: 'scene3d.rays_build', shadows: 'scene3d.rays', lit: 'scene3d.ray_light', probes: 'scene3d.probe_trace',
} as const;
export const RAY_PASSES: readonly string[] = Object.values(PASS);

export type Planted =
  | 'ray_rebuild_untimed' | 'ray_response_shadow_one' | 'candidate_commits_colored' | 'candidate_keeps_first_colored' | 'rays_past_shadow_filter'
  | 'traces_while_still' | 'rays_skip_shadow_map' | 'shadow_rays_without_mask';
export const runRays = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] => runWithRays(bin, out, calls, planted as never);

type Effect = 'shadows' | 'reflections' | 'ao' | 'gi';
export function withRays(doc: JsonObject, effects: Effect[] = ['shadows'], policy: JsonObject = {}): JsonObject {
  const own = doc['light_policy'];
  return { ...doc, budget: { class: 'showpiece' }, light_policy: { ...(own === undefined ? {} : obj(own, 'the light policy')), ...policy, rays: 'auto', effects } };
}

export const receiptOf = (reply: JsonObject, what: string): JsonObject => obj(reply['receipt'], `${what}: the receipt`);
export interface KeptMap { light: string; item: string; reason: string }
export const keptMapsOf = (reply: JsonObject, what: string): KeptMap[] => arr(receiptOf(reply, what)['maps_kept'], `${what}: receipt.maps_kept`).map((v, i) => {
  const row = obj(v, `${what}: receipt.maps_kept[${i}]`);
  return { light: str(row['light'], 'light'), item: str(row['item'], 'item'), reason: str(row['reason'], 'reason') };
});
export function defaultLobeOf(reply: JsonObject, what: string): JsonValue[] {
  const listed = receiptOf(reply, what)['light_response'];
  return listed === undefined ? [] : arr(obj(listed, `${what}: receipt.light_response`)['default_lobe'], `${what}: receipt.light_response.default_lobe`);
}
export const passMs = (frame: JsonObject, name: string, what: string): number => num(obj(frame['passes_ms'], `${what}: passes_ms`)[name], `${what}: passes_ms[${name}]`);

export const linearAt = (out: string, reply: JsonObject, size: [number, number], what: string, n = 0): Linear => linearOf(out, frameAt(reply, n, what), size, what);
export function luxAt(img: Linear, cam: Pinhole, p: V3, rho: number): V3 {
  const [x, y] = project(cam, p);
  return patchMean(img, x, y, 1).map((l) => (Math.PI * l) / rho) as V3;
}
export const lx = (v: readonly number[]): string => `(${v.map(fmt).join(', ')}) lx`;
export function luxWithin(got: V3, want: readonly number[], tol: number, what: string): string[] {
  return got.every((g, c) => Math.abs(g - want[c]!) <= tol * want[c]!) ? [] : [`${what} reads ${lx(got)}, not ${lx(want)} within ${100 * tol}%`];
}

interface Bench {
  fingerprint: () => JsonObject; idleMark: () => unknown; idleSince: (mark: unknown) => number | null; judgeLimit: (o: unknown) => JsonObject;
}
interface Throttle { gpuMark: () => unknown; gpuOthersSince: (mark: unknown) => JsonObject }
const script = async <T>(name: string): Promise<T> => (await import(pathToFileURL(join(REPO, 'scripts', name)).href)) as T;

export type Limits = Record<string, number>;
const RUNS = 5;
export async function judgedReadings(limits: Limits, read: (run: number) => Record<string, number>): Promise<Record<string, string>> {
  const bench = await script<Bench>('benchmark.mjs'); const throttle = await script<Throttle>('throttle.mjs');
  read(0);
  const runs: Record<string, number>[] = []; const idle: (number | null)[] = []; const others: JsonObject[] = [];
  for (let run = 1; run <= RUNS; run++) {
    const cores = bench.idleMark(); const gpu = throttle.gpuMark();
    runs.push(read(run));
    idle.push(bench.idleSince(cores)); others.push(throttle.gpuOthersSince(gpu));
  }
  return Object.fromEntries(Object.entries(limits).map(([what, limit]) => {
    const readings = runs.map((r) => r[what] ?? NaN);
    const verdict = bench.judgeLimit({ limit, runs: readings, fingerprint: bench.fingerprint(), idle, others });
    console.log(`${what}: ${readings.map(fmt).join(', ')} against ${limit}: ${String(verdict['status'])} ${String(verdict['reason'] ?? '')}`);
    return [what, str(verdict['status'], `${what}: the verdict`)];
  }));
}
export function everyStatusPasses(statuses: Record<string, string>): void {
  expect(Object.keys(statuses).filter((what) => statuses[what] === 'FAIL'), 'the readings over their limits').toEqual([]);
  const open = Object.keys(statuses).filter((what) => statuses[what] !== 'PASS');
  if (open.length) inconclusive(`not judged: ${open.map((what) => `${what} reads ${statuses[what]}`).join('; ')}`);
}
