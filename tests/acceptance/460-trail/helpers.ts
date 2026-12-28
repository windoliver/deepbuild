import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  CASTLE_FPS, CASTLE_PACKS, arr, castle, failsNaming, isObject, none, num, obj, runGpu, shown, str, useDir,
  type GpuPlanted, type JsonObject, type JsonValue,
} from '../422/helpers.ts';

export { CASTLE_FPS, arr, castle, failsNaming, isObject, none, num, obj, shown, str, useDir };
export type { JsonObject, JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  11: 'AC11 #460.be51253d',
  12: 'AC12 #460.47793fb1',
  13: 'AC13 #460.8a102eb2',
  14: 'AC14 #460.2702f74a',
  15: 'AC15 #460.548aed3e',
} as const;

export type Planted =
  | 'trail_skips_cascades' | 'shadow_bias_doubled_cascade_2' | 'tone_map_changed' | 'trail_readback_resamples' | 'reports_last_encoded';

export const CASCADES = ['scene3d.cascade.0', 'scene3d.cascade.1', 'scene3d.cascade.2'] as const;
export const SECOND_CASCADE = 'scene3d.cascade.1';
export const LIGHTING = 'scene3d.geometry';
export const TONE_MAP = 'scene3d.output';
export const FIXTURE = 'castle';
export const HD: [number, number] = [1920, 1080];
const HEX = /^[0-9a-f]+$/;

export const tilde = (text: string): string => text.split(process.env['HOME'] ?? '\u0000').join('~');

export function skipOffMetal(skip: (note?: string) => never): void {
  if (process.platform !== 'darwin') skip(`INCONCLUSIVE: deep-gpu draws on macOS's Metal device; this is ${process.platform}; this is not a pass`);
}

export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-460-trail-bin-'));
    const args = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const built = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    if (built.error) error = `scripts/lease could not run: ${built.error.message}`;
    else if (built.status !== 0) error = `scripts/lease ${args.join(' ')} exited ${built.status}: ${tilde(built.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n')).slice(-4000)}`;
    else copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'deep-gpu builds: scripts/lease cargo build --locked --bin deep-gpu').toBe('');
    return join(dir, 'deep-gpu');
  };
}

export function run(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  return runGpu(bin, out, calls, planted as string | undefined as GpuPlanted | undefined);
}

export function castleView(size?: [number, number]): JsonObject {
  const c = castle();
  return { doc: c.doc, look: c.look, size: size ?? c.size, packs: CASTLE_PACKS };
}

export function canonicalDraw(view: JsonObject, trail: boolean): JsonObject {
  return { call: 'view3d', ...view, look: { ...obj(view['look'], 'the look'), history: { mode: 'none' } }, frames: 1, capture: [0], targets: ['final'], ...(trail ? { trail: true } : {}) };
}

export const blessCall = (store: string, view: JsonObject): JsonObject =>
  ({ call: 'decide', via: 'you', store, decision: { bless: { fixture: FIXTURE, view3d: view } } });

export const goldenCall = (store: string, view: JsonObject): JsonObject =>
  ({ call: 'golden', store, fixture: FIXTURE, view3d: view, oracle: 'hash' });

export function decided(reply: JsonObject, what: string): void {
  if (reply['code'] === 'software_adapter') throw Error(`BLOCKED: ${what}: no golden is blessed on a software adapter: ${shown(reply)}; this is not a pass`);
  expect(reply['outcome'], `${what}: your decision blesses the golden: ${shown(reply)}`).toBe('decided');
}

export interface Write { target: string; hash: string }
export interface TrailRow { pass: string; reads: string[]; writes: Write[] }

export function trailRows(value: JsonValue | undefined, what: string): TrailRow[] {
  return arr(value, what).map((v, i) => {
    const r = obj(v, `${what}[${i}]`);
    return {
      pass: str(r['pass'], `${what}[${i}].pass`),
      reads: arr(r['reads'], `${what}[${i}].reads`).map((k, j) => str(k, `${what}[${i}].reads[${j}]`)),
      writes: arr(r['writes'], `${what}[${i}].writes`).map((w, j) => {
        const o = obj(w, `${what}[${i}].writes[${j}]`);
        return { target: str(o['target'], `${what}[${i}].writes[${j}].target`), hash: str(o['hash'], `${what}[${i}].writes[${j}].hash`) };
      }),
    };
  });
}

export interface Kept { fixture: JsonValue; fingerprint: JsonValue; rows: TrailRow[] }
export function keptTrail(store: string, what: string): Kept {
  let text = '';
  try { text = readFileSync(join(store, `${FIXTURE}.trail.json`), 'utf8'); } catch (e) { return expect.fail(`${what}: blessing writes ${FIXTURE}.trail.json beside the golden: ${(e as Error).message}`); }
  const k = obj(JSON.parse(text) as JsonValue, `${what}: ${FIXTURE}.trail.json`);
  return { fixture: k['fixture'] ?? null, fingerprint: k['fingerprint'] ?? null, rows: trailRows(k['rows'], `${what}: ${FIXTURE}.trail.json rows`) };
}

export function goldenFingerprint(store: string): JsonValue {
  return obj(JSON.parse(readFileSync(join(store, `${FIXTURE}.golden.json`), 'utf8')) as JsonValue, `${FIXTURE}.golden.json`)['fingerprint'] ?? null;
}

export function framesByNumber(reply: JsonObject, what: string): Map<number, JsonObject> {
  expect(reply['code'], `${what}: view3d draws the castle, not refused: ${shown(reply)}`).toBeUndefined();
  const frames = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  return new Map(frames.map((f) => [num(f['frame'], `${what}: a frame's number`), f]));
}

export function frameNumbered(frames: Map<number, JsonObject>, n: number, what: string): JsonObject {
  const f = frames.get(n);
  expect(f, `${what}: frame ${n} is reported`).toBeDefined();
  return f!;
}

export const passesOf = (frame: JsonObject, what: string): string[] =>
  arr(frame['passes'], `${what}: passes`).map((p, i) => str(p, `${what}: passes[${i}]`));

export function rowsMissingFromPasses(rows: TrailRow[], passes: string[]): string[] {
  const named = rows.map((r) => r.pass);
  const failures = [
    ...passes.filter((p) => !named.includes(p)).map((p) => `the trail has no row for ${p}, a pass the frame submitted`),
    ...named.filter((p) => !passes.includes(p)).map((p) => `the trail has a row for ${p}, a pass the frame didn't submit`),
    ...rows.filter((r) => r.writes.length === 0).map((r) => `${r.pass}'s row records no hash of anything it wrote`),
    ...rows.flatMap((r) => r.writes.filter((w) => !HEX.test(w.hash)).map((w) => `${r.pass}'s hash of ${w.target} isn't hex: ${w.hash}`)),
  ];
  if (failures.length === 0 && named.join(' ') !== passes.join(' ')) failures.push(`the trail's rows ${named.join(', ')} aren't in the frame's submission order ${passes.join(', ')}`);
  return failures;
}

export function rowsWithOtherHashes(kept: TrailRow[], again: TrailRow[]): string[] {
  const failures: string[] = [];
  if (kept.map((r) => r.pass).join(' ') !== again.map((r) => r.pass).join(' ')) failures.push(`the rows kept (${kept.map((r) => r.pass).join(', ')}) and drawn again (${again.map((r) => r.pass).join(', ')}) name other passes`);
  for (const [i, k] of kept.entries()) {
    const a = again[i];
    if (!a || a.pass !== k.pass) continue;
    if (JSON.stringify(a.reads) !== JSON.stringify(k.reads)) failures.push(`${k.pass}: read ${k.reads.join(', ')} when blessed and ${a.reads.join(', ')} drawn again`);
    if (JSON.stringify(a.writes) !== JSON.stringify(k.writes)) failures.push(`${k.pass}: wrote ${shown(k.writes as unknown as JsonValue)} when blessed and ${shown(a.writes as unknown as JsonValue)} drawn again`);
  }
  return failures;
}
