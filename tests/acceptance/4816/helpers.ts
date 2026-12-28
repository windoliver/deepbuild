import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const MIB = 1024 * 1024;
export const TIMEOUT = 3_600_000;
const RUN_TIMEOUT = 1_200_000;
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export const AC = { 1: '#4816.45a7a30b', 2: '#4816.1b231bc5', 4: '#4816.97592023' } as const;

export const COLOR_FLOOR = 32;
export const OFF_MODAL_FLOOR = 0.05;
export const DRAFTED_WRITTEN_SHARE = 0.9;
export const PIXELS: [number, number] = [320, 240];
const PX_PER_M = 100;
const COLUMNS = 40;

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMac(): void {
  if (process.platform !== 'darwin') inconclusive(`the guard reads a frame drawn on a real adapter, Metal here; this is ${process.platform}`);
}

const BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu', '--features', 'test-meter'];

function buildEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  delete env['CARGO_TARGET_DIR'];
  if (existsSync(RUSTUP_BIN)) env['PATH'] = `${RUSTUP_BIN}:${env['PATH'] ?? ''}`;
  return env;
}

function buildDeepGpu(): string {
  const r = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...BUILD], { cwd: REPO, env: buildEnv(), encoding: 'utf8', maxBuffer: 64 * MIB });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0 && /no grant/.test(r.stdout ?? '')) return `no build grant: ${(r.stdout ?? '').trim().slice(-600)}`;
  if (r.status !== 0) return `${BUILD.join(' ')} failed:\n${(r.stdout ?? '').slice(-1000)}${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useDeepGpu(): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4816-bin-'));
    error = buildDeepGpu();
    if (!error) copyFileSync(join(REPO, 'target', 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    if (/^no build grant/.test(error)) blocked(`${error}: the throttle gave the build no grant`);
    expect(error, `deep-gpu builds: ${BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}

export function useBuiltInCheckout(): () => void {
  let error = 'the build did not run';
  beforeAll(() => { error = buildDeepGpu(); }, TIMEOUT);
  return () => {
    if (/cargo could not run/.test(error)) blocked(`${error}: this machine lacks the Rust toolchain`);
    if (/^no build grant/.test(error)) blocked(`${error}: the throttle gave the build no grant`);
    expect(error, `deep-gpu builds into the checkout's target/debug: ${BUILD.join(' ')}`).toBe('');
  };
}

export function useTemp(): () => string {
  const made: string[] = [];
  afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
  return () => { const d = mkdtempSync(join(tmpdir(), 'deep-4816-')); made.push(d); return d; };
}

export const LOOK = JSON.parse(readFileSync(join(HERE, 'fixtures', 'look.json'), 'utf8')) as JsonObject;

export const REFERENCE: JsonObject = {
  model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '25B78',
};

const camera = (): JsonObject => ({
  kind: 'camera@1',
  params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: PIXELS[0] / PX_PER_M, near: 0.1, far: 100 },
});
const unlit = (rgb: [number, number, number]): JsonObject => ({ kind: 'material@1', params: { base_color: [...rgb, 1], unlit: true } });
const box = (size: [number, number], pos: [number, number], material: string): JsonObject => ({
  kind: 'mark.box@1', params: { size: [...size, 0.1] }, at: { pos: [...pos, 0] }, material,
});

function sceneDoc(title: string, items: Record<string, JsonObject>): JsonObject {
  const ordered = Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #4816 acceptance fixture.`, size: PIXELS, camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, transport: { span: '10s' }, items: ordered,
  };
}

export function flatDoc(): JsonObject {
  return sceneDoc('One flat color', { cam: camera(), grey: unlit([0.5, 0.5, 0.5]), wall: box([100, 100], [0, 0], 'grey') });
}

export function columnsDoc(heightM: number): JsonObject {
  const items: Record<string, JsonObject> = { cam: camera() };
  const width = PIXELS[0] / PX_PER_M / COLUMNS;
  for (let i = 0; i < COLUMNS; i++) {
    items[`m${i}`] = unlit([((i % 4) + 1) / 5, (Math.floor(i / 4) + 1) / 11, 0.35]);
    items[`c${i}`] = box([width * 1.0625, heightM], [-PIXELS[0] / PX_PER_M / 2 + width * (i + 0.5), 0], `m${i}`);
  }
  return sceneDoc(`Forty colored columns ${heightM} m tall`, items);
}
export const TENTH_HEIGHT_M = PIXELS[1] / PX_PER_M / 10;
export const WHOLE_HEIGHT_M = (PIXELS[1] / PX_PER_M) * 1.25;

export function writeDoc(dir: string, name: string, doc: JsonObject): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export function budgetCall(doc: string, extra: JsonObject = {}): JsonObject {
  return {
    call: 'frame_budget', look: LOOK, writer: 'agent:alpha', doc, render: { seconds: 1, pixels: PIXELS }, warmup: 10,
    stub_meter: { frames: [{ from: 0, gpu_ms: 1 }] }, stub_environment: REFERENCE, ...extra,
  };
}

export function runFrameBudget(bin: string, out: string, call: JsonObject, planted?: string): JsonObject {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const shown = `deep-gpu ${args.join(' ')}`;
  const s = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (s.error) throw Error(`${shown}: ${(s.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : s.error.message}`);
  expect(s.status, `${shown} exited 0; stdout: ${(s.stdout ?? '').slice(0, 1000)}; stderr: ${(s.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (s.stdout ?? '').split('\n').filter((l) => l !== '');
  const answer = JSON.parse(lines[lines.length - 1] ?? 'null') as JsonValue;
  expect(isObject(answer) && answer['ok'], `${shown} accepted the scenario: ${show(answer, 2000)}`).toBe(true);
  const replies = isObject(answer) && Array.isArray(answer['replies']) ? answer['replies'] : [];
  const reply = replies[0];
  expect(isObject(reply), `${shown}: one reply: ${show(answer, 2000)}`).toBe(true);
  const r = reply as JsonObject;
  if (r['code'] === 'no_device') blocked(`no GPU adapter to draw on: ${show(r, 600)}`);
  expect(r['code'], `${shown}: the frame_budget call is answered, not refused: ${show(r, 2000)}`).toBeUndefined();
  return r;
}

export interface Guard { colors: number; off_modal: number; written: number; written_share: number; fails: string[] }

export function guardOf(reply: JsonObject): Guard | null {
  const g = reply['guard'];
  if (!isObject(g)) return null;
  const n = (k: string): number => (typeof g[k] === 'number' ? (g[k] as number) : Number.NaN);
  return {
    colors: n('colors'), off_modal: n('off_modal'), written: n('written'), written_share: n('written_share'),
    fails: Array.isArray(g['fails']) ? g['fails'].filter((f): f is string => typeof f === 'string') : [],
  };
}

export function gpuVerdict(reply: JsonObject): JsonValue | undefined {
  const limits = reply['limits'];
  const gpu = isObject(limits) ? limits['gpu'] : undefined;
  return isObject(gpu) ? gpu['verdict'] : undefined;
}

export const BENCH_PASSES = ['scene3d.geometry', 'scene3d.output'] as const;

export function runBench(args: string[]): JsonObject {
  const argv = [join(REPO, 'benchmarks', 'canvas.mjs'), 'costs', ...args];
  const shown = `node benchmarks/canvas.mjs costs ${args.join(' ')}`;
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' };
  delete env['CARGO_TARGET_DIR'];
  const s = spawnSync(process.execPath, argv, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * MIB, timeout: RUN_TIMEOUT, killSignal: 'SIGKILL' });
  if (s.error) throw Error(`${shown}: ${(s.error as NodeJS.ErrnoException).code === 'ETIMEDOUT' ? 'did not finish within its timeout' : s.error.message}`);
  expect(s.status, `${shown} exited 0 with no cargo on PATH; stdout: ${(s.stdout ?? '').slice(-1000)}; stderr: ${(s.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (s.stdout ?? '').split('\n').filter((l) => l.startsWith('{'));
  const report = JSON.parse(lines[lines.length - 1] ?? 'null') as JsonValue;
  expect(isObject(report), `${shown} printed its report as its last JSON line: ${(s.stdout ?? '').slice(-1000)}`).toBe(true);
  return report as JsonObject;
}

export interface Refusal { pass: string; scene: string | null; fails: string[] }

export function refusalsOf(report: JsonObject): Refusal[] | null {
  const r = report['refused'];
  if (!Array.isArray(r)) return null;
  return r.filter(isObject).map((x) => ({
    pass: typeof x['pass'] === 'string' ? x['pass'] : '',
    scene: typeof x['scene'] === 'string' ? x['scene'] : null,
    fails: Array.isArray(x['fails']) ? x['fails'].filter((f): f is string => typeof f === 'string') : [],
  }));
}

export function termsOf(report: JsonObject): JsonObject {
  const t = report['terms'];
  return isObject(t) ? t : {};
}
