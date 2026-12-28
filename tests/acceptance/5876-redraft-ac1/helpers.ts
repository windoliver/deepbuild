import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const PLANTED_PASS = 'effects.particles';
export const PLANTED_READ = 'frame_cost_ranks_by_estimate';
export const WORK_PRODUCT_GPU_MS = 2;
export const SAVES_WITHIN = 0.25;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const CARGO_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'),
  CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
};
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5876-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-5876-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5876-bin-'));
    const args = ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
    const r = spawnSync('cargo', args, { cwd: REPO, env: CARGO_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) error = `cargo ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(CARGO_ENV.CARGO_TARGET_DIR!, 'debug', 'deep-show'), join(dir, 'deep-show'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, 'deep-show builds').toBe('');
    return join(dir, 'deep-show');
  };
}

export async function onReferenceMac(): Promise<{ yes: boolean; why: string }> {
  const { judgeMachine } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { judgeMachine(): { status: string; reason?: string } };
  const judged = judgeMachine();
  return { yes: judged.status === 'PASS', why: judged.reason ?? '' };
}

const SESSION = { id: 'sess-alpha', thread: 'thread-alpha', process: { pid: 4100, start: 1_000 } } as const;
export const DOC_ID = '01JC5876D0000000000000000A';

function scenario(evidence: string, calls: JsonObject[], planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: 'Claude Code: frame cost', process: SESSION.process } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1920, 1080] } },
    docs: { [DOC_ID]: { panel: 'main' } },
    ...(planted ? { planted } : {}),
    calls,
  };
}

const showCall = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION.id, doc: DOC_ID, document, include: ['issues'] });
const frameCostCall = (): JsonObject => ({ call: 'deep_query', session: SESSION.id, doc: DOC_ID, what: 'frame_cost', of: { t: '1s' }, window: 120 });

export function sceneWithVeil(veil: boolean): JsonObject {
  const items: JsonObject = {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [4, 3, 6], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 100 } },
    floor: { id: 'floor', kind: 'mark.box@1', name: 'Floor', order: 'a1', params: { size: [8, 0.1, 8], paint: { fill: { role: 'muted' } } }, at: { pos: [0, -0.05, 0] } },
    lamp: { id: 'lamp', kind: 'mark.box@1', name: 'Lamp', order: 'a2', params: { size: [1, 1, 1], paint: { fill: { role: 'accent' } } }, at: { pos: [0, 0.5, 0] } },
    sun: { id: 'sun', kind: 'light.sun@1', name: 'Sun', order: 'a3', params: { illuminance: Math.PI, shadow: true }, at: { rot: [-55, -40, 0] } },
  };
  if (veil) {
    items['veil'] = {
      id: 'veil', kind: 'particles@1', name: 'Veil', order: 'b0', at: { pos: [0, 0.5, 0] },
      params: {
        count: 8, emit: { shape: 'point', rate: 0, bursts: [{ t: 0, count: 8 }] }, life: [3600, 3600],
        motion: { ballistic: { velocity: [0, 0, 0], gravity: [0, 0, 0], drag: 0 } },
        draw: 'puff', size: 4096, opacity: 0.1, color: [{ at: 0, role: 'accent' }], seed: 7,
      },
    };
  }
  return {
    format: 1, profile: 'scene', title: veil ? 'Veiled lamp' : 'Lamp',
    description: veil ? 'A box on a floor under a casting sun, behind eight still puffs that each cover the whole view.' : 'A box on a floor under a casting sun.',
    size: [1920, 1080], camera: 'cam', budget: { class: 'work_product' }, transport: { span: '2s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } },
    items,
  };
}

export function coefficientsPricingPassNearNothing(dir: string, pass: string): string {
  const file = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas', 'costs.json'), 'utf8')) as JsonObject;
  const terms = file['terms'] as JsonObject;
  terms[pass] = { ...(terms[pass] as JsonObject), ns_per_pass: 1, us_per_mb: 0.0001, us_per_mb_above: 0.0001 };
  const path = join(dir, 'costs-underpriced.json');
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  return path;
}

export interface Read { shown: JsonObject; read: JsonObject }

export function readFrameCost(bin: string, evidence: string, document: JsonObject, opts: { costs?: string; planted?: string } = {}): Read {
  const input = scenario(evidence, [showCall(document), frameCostCall()], opts.planted);
  const r = spawnSync(bin, ['run', ...(opts.costs ? ['--costs', opts.costs] : [])], { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let first: JsonObject | null = null;
  try { first = line ? (JSON.parse(line) as JsonObject) : null; } catch { first = null; }
  expect(first?.['ok'], `deep-show run answers the scenario with the frame_cost read: ${brief(first)} ${(r.stderr ?? '').slice(0, 2000)}`).toBe(true);
  const list = first!['replies'];
  expect(Array.isArray(list) && list.length === 2, `one reply per call: ${brief(first)}`).toBe(true);
  const [shown, read] = list as JsonObject[];
  expect(shown!['outcome'], `the scene is presented: ${brief(shown, 2000)}`).toBe('presented');
  return { shown: shown!, read: read! };
}

export function expectInconclusiveNamingReferenceMac(read: JsonObject, what: string): void {
  expect(Object.values(read), `${what} is INCONCLUSIVE off the reference Mac: ${brief(read, 2000)}`).toContain('INCONCLUSIVE');
  expect(JSON.stringify(read), `${what} names the reference Mac as why`).toMatch(/reference Mac/i);
  expect(numbersUnder(read, ['frame', 'rows', 'against']), `${what} carries no number: ${brief(read, 2000)}`).toEqual([]);
  expect(timesAnywhere(read), `${what} carries no time: ${brief(read, 2000)}`).toEqual([]);
}

function numbersUnder(read: JsonObject, keys: string[]): string[] {
  const found: string[] = [];
  const walk = (v: JsonValue | undefined, path: string): void => {
    if (typeof v === 'number') found.push(`${path} = ${v}`);
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (isObject(v)) for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  for (const k of keys) walk(read[k], k);
  return found;
}

function timesAnywhere(v: JsonValue | undefined, path = ''): string[] {
  if (Array.isArray(v)) return v.flatMap((x, i) => timesAnywhere(x, `${path}[${i}]`));
  if (!isObject(v)) return [];
  return Object.entries(v).flatMap(([k, x]) => (/_ms$|^share$/.test(k) && typeof x === 'number' ? [`${path}.${k} = ${x}`] : timesAnywhere(x, `${path}.${k}`)));
}

export function measuredMs(row: JsonObject): number {
  return Math.max(typeof row['gpu_ms'] === 'number' ? row['gpu_ms'] : 0, typeof row['cpu_ms'] === 'number' ? row['cpu_ms'] : 0);
}

export function rowsOf(read: JsonObject, what: string): JsonObject[] {
  const rows = read['rows'];
  expect(Array.isArray(rows) && rows.length > 0 && rows.every(isObject), `${what} holds rows: ${brief(read, 2000)}`).toBe(true);
  return rows as JsonObject[];
}

export function rankingFailures(read: JsonObject, what: string): string[] {
  const rows = rowsOf(read, what);
  const out: string[] = [];
  rows.forEach((row, i) => {
    const heavier = rows.slice(i + 1).find((later) => measuredMs(later) > measuredMs(row));
    if (heavier) out.push(`row ${String(heavier['id'])} measured ${measuredMs(heavier)} ms ranks below row ${String(row['id'])} measured ${measuredMs(row)} ms`);
  });
  return out;
}

export function frameGpuMs(read: JsonObject, pct: 'p50' | 'p95', what: string): number {
  const frame = read['frame'];
  const gpu = isObject(frame) ? frame['gpu_ms'] : undefined;
  const v = isObject(gpu) ? gpu[pct] : undefined;
  expect(typeof v === 'number' && Number.isFinite(v), `${what}: frame.gpu_ms.${pct} is a number: ${brief(frame, 1000)}`).toBe(true);
  return v as number;
}

export function expectMeasuredOnReferenceMac(read: JsonObject, what: string): void {
  expect(Object.values(read), `${what} is a measurement on the reference Mac, not INCONCLUSIVE: ${brief(read, 2000)}`).not.toContain('INCONCLUSIVE');
  expect(read['machine'], `${what} names the machine it came from`).toBeTruthy();
  expect(read['profile'], `${what} names the build profile it came from`).toBeTruthy();
}
