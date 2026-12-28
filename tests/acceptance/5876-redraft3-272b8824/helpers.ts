import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const AC = '#5876.272b8824';
export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SIZE: [number, number] = [1280, 720];
export const CLASS = 'figure';
export const CLASS_GPU_MS = 2;
export const PLANTED = 'frame_cost_ranks_by_estimate';
const SHIPPED_COSTS = join(REPO, 'crates', 'deep-canvas', 'costs.json');

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const BUILD_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'),
};
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5876-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}

export function failsNaming(failures: readonly string[], name: string, what: string): void {
  expect(failures.length, `${what} fails the ranking check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5876-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useReleaseDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5876-bin-'));
    const args = ['scripts/lease', 'cargo', 'build', '--release', '--locked', '--bin', 'deep-show'];
    const r = spawnSync('sh', args, { cwd: REPO, env: BUILD_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) error = `sh ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(BUILD_ENV.CARGO_TARGET_DIR!, 'release', 'deep-show'), join(dir, 'deep-show'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, 'deep-show builds in release').toBe('');
    return join(dir, 'deep-show');
  };
}

const SESSION = { id: 'sess-5876', thread: 'thread-5876', process: { pid: 4100, start: 1_000 } } as const;
const DOC_ID = '01JC5876D0000000000000000A';

function withIds(items: Record<string, JsonObject>): JsonObject {
  const out: JsonObject = {};
  Object.entries(items).forEach(([id, item], i) => { out[id] = { id, name: id, order: `a${String(i).padStart(2, '0')}`, ...item }; });
  return out;
}

const ripple = (): JsonObject => ({
  kind: 'effect@1',
  params: { kind: 'wave_field', anchor: 'centre', axis: [0, 1, 0], resolution: 'full', wave_field: { amplitude: 2, wavelength: 0.6, speed: 0.8, radius: 40, role: 'ink' } },
  at: { pos: [0, 0, 0] },
});

export function sceneWithEightFullFrameRipples(planted: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 4, 0.001], target: [0, 0, 0], fov: 60, near: 0.1, far: 100 } },
    centre: { kind: 'mark.box@1', params: { size: [0.01, 0.01, 0.01], paint: { fill: { role: 'ink' } } }, at: { pos: [0, 0, 0] } },
  };
  if (planted) for (let k = 0; k < 8; k++) items[`ripple_${k}`] = ripple();
  return {
    format: 1, profile: 'scene', title: planted ? 'Eight full-frame ripples' : 'No ripples',
    description: 'A camera over one tiny box, with or without eight full-frame wave fields drawn by one pass.',
    size: SIZE, camera: 'cam', transport: { span: '4s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: CLASS },
    items: withIds(items),
  };
}

export function costsWithGeometryOverpriced(dir: string): string {
  const file = JSON.parse(readFileSync(SHIPPED_COSTS, 'utf8')) as JsonObject;
  const terms = file['terms'] as JsonObject;
  const geometry = terms['scene3d.geometry'] as JsonObject;
  geometry['ns_per_pass'] = (geometry['ns_per_pass'] as number) * 1000;
  const path = join(dir, 'costs-geometry-overpriced.json');
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  return path;
}

export interface Read { shown: JsonObject; read: JsonObject }

export function frameCostRead(bin: string, evidence: string, document: JsonObject, opts: { costs?: string; planted?: string } = {}): Read {
  const input: JsonObject = {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: 'Claude Code: frame cost', process: SESSION.process } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC_ID]: { panel: 'main' } },
    ...(opts.planted ? { planted: opts.planted } : {}),
    calls: [
      { call: 'deep_show', session: SESSION.id, doc: DOC_ID, document, include: ['issues'] },
      { call: 'deep_query', session: SESSION.id, doc: DOC_ID, what: 'frame_cost', of: { t: '0s' }, at: 'step', window: 120, cap: 200 },
    ],
  };
  const args = ['run', ...(opts.costs ? ['--costs', opts.costs] : [])];
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let first: JsonValue = null;
  try { first = line ? (JSON.parse(line) as JsonValue) : null; } catch { first = null; }
  expect(isObject(first) && first['ok'], `deep-show run answers the scenario: ${brief(first)} ${(r.stderr ?? '').slice(0, 2000)}`).toBe(true);
  const list = (first as JsonObject)['replies'];
  expect(Array.isArray(list) && list.length === 2, `one reply per call: ${brief(first)}`).toBe(true);
  const [shown, read] = list as JsonObject[];
  return { shown: shown!, read: read! };
}

export function measuredOnTheReferenceMac(read: JsonObject, what: string): void {
  if (read['status'] === 'INCONCLUSIVE' || read['verdict'] === 'INCONCLUSIVE') expect.fail(`INCONCLUSIVE: ${what}: ${brief(read, 1200)}; this is not a pass`);
  expect(typeof read['machine'] === 'string' || isObject(read['machine']), `${what} names its machine: ${brief(read, 1200)}`).toBe(true);
  expect(read['profile'], `${what} names its build profile: ${brief(read, 1200)}`).toBeTruthy();
}

export function rowsOf(read: JsonObject): JsonObject[] {
  return (Array.isArray(read['rows']) ? read['rows'] : []).filter(isObject);
}

export function passIds(read: JsonObject): string[] {
  return rowsOf(read).filter((r) => r['kind'] === 'pass').map((r) => String(r['id']));
}

export function frameGpuMs(read: JsonObject, percentile: 'p50' | 'p95'): number {
  const frame = isObject(read['frame']) ? read['frame'] : {};
  const gpu = frame['gpu_ms'];
  if (isObject(gpu) && typeof gpu[percentile] === 'number') return gpu[percentile] as number;
  const at = frame[percentile];
  if (isObject(at) && typeof at['gpu_ms'] === 'number') return at['gpu_ms'] as number;
  expect.fail(`the read's frame carries no ${percentile} GPU time: ${brief(frame, 800)}`);
}

export function savesMs(row: JsonObject): number {
  const s = row['saves_ms'];
  if (typeof s === 'number') return s;
  if (isObject(s) && typeof s['ms'] === 'number') return s['ms'] as number;
  if (isObject(s) && typeof s['estimate'] === 'number') return s['estimate'] as number;
  expect.fail(`the row ${String(row['id'])} carries no saves_ms number: ${brief(row, 600)}`);
}

export function rankingByMeasuredTimeFailures(read: JsonObject): string[] {
  const rows = rowsOf(read);
  const time = (r: JsonObject): number => Math.max(typeof r['gpu_ms'] === 'number' ? r['gpu_ms'] : 0, typeof r['cpu_ms'] === 'number' ? r['cpu_ms'] : 0);
  const out: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    const before = rows[i - 1]!;
    const row = rows[i]!;
    if (time(row) > time(before)) out.push(`row ${String(before['id'])} at ${time(before)} ms measured is ranked above row ${String(row['id'])} at ${time(row)} ms measured`);
  }
  return out;
}
