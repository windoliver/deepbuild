import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SHIPPED = join(REPO, 'crates', 'deep-canvas', 'costs.json');
export const FLOOR = 0.0001;
export const SMALL_PX = 256 * 256;
export const LARGE_PX = 1024 * 1024;
export const MEASURED = ['scene3d.geometry', 'scene3d.output', 'effects.grid', 'effects.shadow', 'effects.particles', 'effects.outline', 'effects.glow'] as const;
export const SCENE_PASSES = ['scene3d.geometry', 'scene3d.object_id', 'scene3d.output', 'scene3d.shadow'] as const;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const CARGO_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'),
  CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
};
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4631-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}
export const within = (actual: number, expected: number, share: number): boolean => Math.abs(actual - expected) <= share * Math.abs(expected);

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4631-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export const shipped = (): JsonObject => JSON.parse(readFileSync(SHIPPED, 'utf8')) as JsonObject;
export const termsOf = (file: JsonObject): JsonObject => (isObject(file['terms']) ? file['terms'] : {});

export function coefficientsWith(dir: string, name: string, terms: Record<string, JsonObject>, drop: Record<string, string[]> = {}): string {
  const file = shipped();
  const all = termsOf(file);
  for (const [pass, t] of Object.entries(terms)) all[pass] = t;
  for (const [pass, keys] of Object.entries(drop)) if (isObject(all[pass])) for (const k of keys) delete (all[pass] as JsonObject)[k];
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  return path;
}

export interface Fitted { status: number | null; output: string; file: JsonObject | null; path: string }

export function benchFits(dir: string, readings: Record<string, { 256: number; 1024: number }>, planted?: string): Fitted {
  const input = join(dir, `readings${planted ? `-${planted}` : ''}.json`);
  const out = join(dir, `fitted${planted ? `-${planted}` : ''}.json`);
  writeFileSync(input, JSON.stringify(readings));
  const args = [join(REPO, 'benchmarks', 'canvas.mjs'), 'costs-fit', '--readings', input, '--out', out, ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', timeout: 120_000, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 });
  let file: JsonObject | null = null;
  try { file = JSON.parse(readFileSync(out, 'utf8')) as JsonObject; } catch { file = null; }
  return { status: r.status, output: `${r.stdout ?? ''}${r.stderr ?? ''}`.slice(0, 3000), file, path: out };
}

export function fittedTerms(fitted: Fitted, pass: string): JsonObject {
  expect(fitted.status, `node benchmarks/canvas.mjs costs-fit exits 0; it printed:\n${fitted.output}`).toBe(0);
  expect(fitted.file, `costs-fit writes its coefficients file to --out; it printed:\n${fitted.output}`).not.toBeNull();
  const t = termsOf(fitted.file!)[pass];
  expect(isObject(t), `the written file holds terms for ${pass}: ${brief(fitted.file)}`).toBe(true);
  return t as JsonObject;
}

export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4631-bin-'));
    const args = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'];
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

const SESSION = { id: 'sess-alpha', thread: 'thread-alpha', process: { pid: 4100, start: 1_000 } } as const;
export const DOC_ID = '01JC4631D0000000000000000A';

export function scenario(evidence: string, calls: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: 'Claude Code: costs', process: SESSION.process } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1200, 800] } },
    docs: { [DOC_ID]: { panel: 'main' } },
    ...extra,
    calls,
  };
}

export const showCall = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: SESSION.id, doc: DOC_ID, document, include: ['issues'] });
export const costCall = (): JsonObject => ({ call: 'deep_query', session: SESSION.id, doc: DOC_ID, what: 'cost', t: '0s', by: 'gpu_ms', cap: 1000 });

export interface Started { status: number | null; first: JsonObject | null; stderr: string }

export function deepShowRun(bin: string, costs: string | null, input: JsonObject): Started {
  const r = spawnSync(bin, ['run', ...(costs ? ['--costs', costs] : [])], { cwd: REPO, input: `${JSON.stringify(input)}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let first: JsonObject | null = null;
  try { first = line ? (JSON.parse(line) as JsonObject) : null; } catch { first = null; }
  return { status: r.status, first, stderr: (r.stderr ?? '').slice(0, 2000) };
}

export function replies(started: Started, count: number): JsonObject[] {
  expect(started.first?.['ok'], `deep-show run answers the scenario: ${brief(started.first)} ${started.stderr}`).toBe(true);
  const list = started.first!['replies'];
  expect(Array.isArray(list) && list.length === count, `one reply per call: ${brief(started.first)}`).toBe(true);
  return (list as JsonValue[]).map((x) => x as JsonObject);
}

export function sealFailures(bin: string, costs: string, evidence: string): string[] {
  const started = deepShowRun(bin, costs, scenario(evidence, [showCall(boardDoc())]));
  if (started.first?.['ok'] === true) return [];
  return [`the coefficients file is refused: ${brief(started.first, 2000)} ${started.stderr}`];
}

export function refusalNaming(bin: string, costs: string, evidence: string, pass: string): string[] {
  const started = deepShowRun(bin, costs, scenario(evidence, [showCall(boardDoc())]));
  const line = started.first;
  const out: string[] = [];
  if (line?.['ok'] !== false) out.push(`deep-show started with the file and answered: ${brief(line, 600)}`);
  else if (line['code'] !== 'seal_refused' && line['code'] !== 'costs_refused') out.push(`the refusal's code is ${brief(line['code'])}, not seal_refused or costs_refused`);
  if (started.status === 0) out.push('deep-show exited 0 with the file');
  if (!JSON.stringify(line ?? {}).includes(pass)) out.push(`the refusal doesn't name ${pass}: ${brief(line, 2000)}`);
  return out;
}

export function boardDoc(): JsonObject {
  return {
    format: 1, profile: 'board', title: 'Seal', description: 'One rect, to see the process start.', size: [320, 200],
    items: { r1: { id: 'r1', kind: 'rect@1', name: 'Rect', order: 'a0', params: { box: [20, 20, 40, 40], paint: { fill: { role: 'muted' } } } } },
  };
}

export function sceneDoc(size: [number, number], budget: JsonObject): JsonObject {
  return {
    format: 1, profile: 'scene', title: 'Passes', description: 'A box on a floor under a casting sun.', size, camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget,
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'perspective', position: [4, 3, 6], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 100 } },
      floor: { id: 'floor', kind: 'mark.box@1', name: 'Floor', order: 'a1', params: { size: [8, 0.1, 8] }, at: { pos: [0, -0.05, 0] } },
      lamp: { id: 'lamp', kind: 'mark.box@1', name: 'Lamp', order: 'a2', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] } },
      sun: { id: 'sun', kind: 'light.sun@1', name: 'Sun', order: 'a3', params: { illuminance: Math.PI, shadow: true }, at: { rot: [-55, -40, 0] } },
    },
  };
}

export interface Costed { shown: JsonObject; cost: JsonObject }

export function costOfScene(bin: string, costs: string, evidence: string, document: JsonObject, planted?: string): Costed {
  const [shown, cost] = replies(deepShowRun(bin, costs, scenario(evidence, [showCall(document), costCall()], planted ? { planted } : {})), 2);
  return { shown: shown!, cost: cost! };
}

export function presented(costed: Costed, what: string): void {
  expect(costed.shown['outcome'], `${what} is presented: ${brief(costed.shown, 2000)}`).toBe('presented');
}

export function gpuTotalMs(cost: JsonObject): number | null {
  const totals = cost['totals'];
  return isObject(totals) && typeof totals['gpu_ms'] === 'number' ? totals['gpu_ms'] : null;
}

export function passGpuMs(cost: JsonObject, pass: string): number | null {
  const rows = Array.isArray(cost['rows']) ? cost['rows'] : [];
  const row = rows.find((r) => isObject(r) && r['pass'] === pass);
  return isObject(row) && typeof row['gpu_ms'] === 'number' ? row['gpu_ms'] : null;
}

export const referenceModels = async (): Promise<string[]> =>
  ((await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { references: { model: string }[] }).references.map((r) => r.model);
