import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SHIPPED = join(REPO, 'crates', 'deep-canvas', 'costs.json');
export const FLOOR = 0.0001;
export const THIRTEEN = [
  'scene3d.cull', 'scene3d.depth_pyramid', 'scene3d.light_clusters', 'scene3d.ao', 'scene3d.cascade', 'scene3d.local_shadow',
  'scene3d.mirror', 'scene3d.water', 'scene3d.dof', 'scene3d.inset_view', 'scene3d.inset_unlit', 'scene3d.flare', 'scene3d.local_tone',
] as const;
export const EFFECTS_FIVE = ['effects.strokes', 'effects.wave_field', 'effects.arc', 'effects.checks', 'effects.haze'] as const;
export const SHADOW_PASSES = ['scene3d.shadow', 'scene3d.cascade', 'scene3d.local_shadow', 'scene3d.colored'] as const;

for (const key of Object.keys(process.env)) if (key.startsWith('CLAUDE') || key.startsWith('DEEP_') || key.startsWith('GIT_') || key === 'AI_AGENT') delete process.env[key];
const BUILD_ENV: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? ''}`,
  CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'),
  CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
};
const HOME = realpathSync(mkdtempSync(join(tmpdir(), 'deep-3030-home-')));
process.env.HOME = HOME;
afterAll(() => { rmSync(HOME, { recursive: true, force: true }); });

export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (o: JsonObject, k: string): number => (typeof o[k] === 'number' ? (o[k] as number) : 0);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails this check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const name of names) expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}

export function useScratch(): () => string {
  let dir = '';
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-3030-'))); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useDeepShow(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-3030-bin-'));
    const args = ['scripts/lease', 'cargo', 'build', '--locked', '--bin', 'deep-show'];
    const r = spawnSync('sh', args, { cwd: REPO, env: BUILD_ENV, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) error = `sh ${args.join(' ')} failed: ${r.error?.message ?? ''}${(r.stderr ?? '').slice(-4000)}`;
    else copyFileSync(join(BUILD_ENV.CARGO_TARGET_DIR!, 'debug', 'deep-show'), join(dir, 'deep-show'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => {
    expect(error, 'deep-show builds').toBe('');
    return join(dir, 'deep-show');
  };
}

export const shipped = (): JsonObject => JSON.parse(readFileSync(SHIPPED, 'utf8')) as JsonObject;
export const termsOf = (file: JsonObject): JsonObject => (isObject(file['terms']) ? file['terms'] : {});

export function writeCoefficients(dir: string, name: string, change: (terms: JsonObject) => void): string {
  const file = shipped();
  change(termsOf(file));
  const path = join(dir, name);
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
  return path;
}

export function pricesSomething(terms: JsonValue | undefined): boolean {
  if (!isObject(terms)) return false;
  return num(terms, 'ns_per_px') > FLOOR || ['ns_per_pass', 'ns_per_item', 'ns_per_vertex', 'us_per_mb', 'us_per_mb_above'].some((k) => num(terms, k) > 0);
}

export function termAt(terms: JsonValue | undefined, px: number): { gpuMs: number; gpuMb: number } {
  const t = isObject(terms) ? terms : {};
  const mb = (px * num(t, 'rw_bytes_per_px')) / 1e6;
  const usPerMb = num(t, 'step_mb') > 0 && mb >= num(t, 'step_mb') ? num(t, 'us_per_mb_above') : num(t, 'us_per_mb');
  const ns = num(t, 'ns_per_pass') + num(t, 'ns_per_px') * px + mb * usPerMb * 1e3;
  return { gpuMs: ns / 1e6, gpuMb: (num(t, 'bytes_per_px') * px) / 1e6 };
}

const SESSION = { id: 'sess-alpha', thread: 'thread-alpha', process: { pid: 4100, start: 1_000 } } as const;
export const DOC_ID = '01JC3030D0000000000000000A';

export function scenario(evidence: string, calls: JsonObject[], extra: JsonObject = {}): JsonObject {
  return {
    evidence,
    sessions: { [SESSION.id]: { thread: SESSION.thread, name: 'Claude Code: pass terms', process: SESSION.process } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1200, 800] } },
    docs: { [DOC_ID]: { panel: 'main' } },
    ...extra,
    calls,
  };
}

export const registryCall = (): JsonObject => ({ call: 'registry' });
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

export function sealedRegistry(bin: string, costs: string | null, evidence: string): JsonObject {
  const [registry] = replies(deepShowRun(bin, costs, scenario(evidence, [registryCall()])), 1);
  return registry!;
}

export function sealRefusal(bin: string, costs: string, evidence: string, names: readonly string[]): string[] {
  const started = deepShowRun(bin, costs, scenario(evidence, [registryCall()]));
  const line = started.first;
  const out: string[] = [];
  if (line?.['ok'] !== false) out.push(`deep-show run --costs <file> seals the file and answers: ${brief(line, 300)}`);
  for (const name of names) if (!JSON.stringify(line ?? {}).includes(name)) out.push(`the seal's answer doesn't name ${name}: ${brief(line, 1200)}`);
  return out;
}

const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
function stored(root: string, bytes: Buffer): string {
  const h = sha256(bytes);
  mkdirSync(join(root, h.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, h.slice(0, 2), h.slice(2)), bytes);
  return h;
}

const LOOK_ID = 'look-3030';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

export function look(change: JsonObject = {}): JsonObject {
  return {
    id: LOOK_ID, format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #3030 acceptance look: a near-black ground, four roles, tone map none, the finish at identity.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', lagoon: '#1aa3c8' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', accent: 'lagoon' },
    themes: { light: {}, dark: {} },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' },
    legend: 'auto',
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -0.2630344058337938, finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
    ...change,
  };
}

export const AO: JsonObject = { radius: 0.5, strength: 1, samples: 8, resolution: 'half', multi_bounce: true, specular: true };

export interface Scene { title: string; size: [number, number]; budget: string; items: Record<string, JsonObject>; look: JsonObject }

export function boxUnderASun(title: string, size: [number, number], budget = 'export'): Scene {
  return {
    title, size, budget, look: look(),
    items: {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [4, 3, 6], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 100 } },
      floor_mat: { kind: 'material@1', params: { base_color: [0.5, 0.5, 0.5, 1], roughness: 0.8 } },
      floor: { kind: 'mark.box@1', params: { size: [8, 0.1, 8] }, at: { pos: [0, -0.05, 0] }, material: 'floor_mat' },
      box: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] } },
      sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false }, at: { rot: [-55, -40, 0] } },
    },
  };
}

const params = (scene: Scene, id: string): JsonObject => scene.items[id]!['params'] as JsonObject;

export const TURNS: Record<string, (scene: Scene) => void> = {
  'scene3d.mirror': (s) => { params(s, 'floor_mat')['mirror'] = { strength: 0.8, blur: 0, plane: 'floor' }; },
  'scene3d.dof': (s) => { s.items['lens'] = { kind: 'effect@1', params: { kind: 'dof', dof: { focus: 'box' } } }; },
  'scene3d.ao': (s) => { s.look = { ...s.look, ao: AO }; },
  'scene3d.water': (s) => { params(s, 'floor_mat')['water'] = { waves: [{ direction: 0, length: 4, amplitude: 0.02, steepness: 0 }] }; },
  'scene3d.cascade': (s) => { Object.assign(params(s, 'sun'), { shadow: true, cascades: 4 }); },
};

export function withEveryPass(scene: Scene): Scene {
  for (const turn of Object.values(TURNS)) turn(scene);
  scene.look = { ...scene.look, local: { strength: 0.5 } };
  scene.items['glare'] = { kind: 'effect@1', params: { kind: 'flare', flare: { from: 'lights', ghosts: 4 } } };
  scene.items['pebble'] = { kind: 'mark.box@1', params: { size: [0.1, 0.1, 0.1] }, at: { pos: [0, -5, 0] } };
  scene.items['crowd'] = {
    kind: 'instance@1',
    params: { of: ['pebble'], proto: Array.from({ length: 300 }, () => 0), pos: Array.from({ length: 300 }, (_, i) => [-3 + (i % 20) * 0.3, 0.05, -3 + Math.floor(i / 20) * 0.4]) },
  };
  scene.items['fill'] = { kind: 'light.point@1', params: { power: 400, range: 6, fill: true }, at: { pos: [2, 2, 2] } };
  scene.items['spot'] = { kind: 'light.spot@1', params: { power: 800, outer: 30, shadow: true }, at: { pos: [-2, 4, 2], rot: [-60, 0, 0] } };
  scene.items['cam2'] = { kind: 'camera@1', params: { projection: 'perspective', position: [-4, 3, 6], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 100 } };
  scene.items['panel'] = { kind: 'display@1', params: { size: [0.6, 0.4], bezel: 0.02 }, at: { pos: [-2, 1, 0] } };
  scene.items['window'] = { kind: 'inset@1', params: { face: 'panel#screen', size: [0.3, 0.2], px_per_unit: 200, view: { camera: 'cam2' } } };
  scene.items['map'] = {
    kind: 'inset@1',
    params: { size: [2, 2], px_per_unit: 50, content: { ground: { kind: 'rect@1', order: 'a0', params: { box: [0, 0, 60, 40], paint: { fill: { role: 'accent' } } } } }, project: { onto: 'floor', shading: 'unlit' } },
    at: { pos: [0, 0, 0] },
  };
  return scene;
}

export function documentOf(scene: Scene, evidence: string): JsonObject {
  const sha = stored(evidence, Buffer.from(JSON.stringify(scene.look)));
  const items: JsonObject = {};
  Object.entries(scene.items).forEach(([id, item], i) => {
    items[id] = { id, name: id[0]!.toUpperCase() + id.slice(1), order: `a${String(i).padStart(2, '0')}`, ...item };
  });
  return {
    format: 1, profile: 'scene', title: scene.title, description: `${scene.title}: the #3030 acceptance scene.`, size: scene.size, camera: 'cam',
    requires: { modules: { scene3d: '^1' } }, budget: { class: scene.budget },
    look: { asset: `${LOOK_ID}@1` }, assets: { [LOOK_ID]: { sha256: sha, license: LICENSE } },
    items,
  };
}

export interface Costed { registry: JsonObject; shown: JsonObject; cost: JsonObject }

export function costOf(bin: string, evidence: string, scene: Scene, planted?: string): Costed {
  const document = documentOf(scene, evidence);
  const [registry, shown, cost] = replies(deepShowRun(bin, null, scenario(evidence, [registryCall(), showCall(document), costCall()], planted ? { planted } : {})), 3);
  return { registry: registry!, shown: shown!, cost: cost! };
}

export function presented(costed: Costed, what: string): void {
  expect(costed.shown['outcome'], `${what} is presented: ${brief(costed.shown, 2500)}`).toBe('presented');
}

export function totals(cost: JsonObject): { gpuMs: number; gpuMb: number } {
  const t = isObject(cost['totals']) ? cost['totals'] : {};
  return { gpuMs: num(t, 'gpu_ms'), gpuMb: num(t, 'gpu_mb') };
}

export function passRow(cost: JsonObject, pass: string): JsonObject | null {
  const rows = Array.isArray(cost['rows']) ? cost['rows'] : [];
  const row = rows.find((r) => isObject(r) && r['pass'] === pass);
  return isObject(row) ? row : null;
}

export function charged(cost: JsonObject, pass: string): { gpuMs: number; gpuMb: number } {
  const row = passRow(cost, pass);
  return row ? { gpuMs: num(row, 'gpu_ms'), gpuMb: num(row, 'gpu_mb') } : { gpuMs: 0, gpuMb: 0 };
}

export function sealedTerms(registry: JsonObject, pass: string): JsonValue | undefined {
  const costs = isObject(registry['costs']) ? registry['costs'] : {};
  const entry = costs[pass];
  return isObject(entry) ? entry['terms'] : undefined;
}
