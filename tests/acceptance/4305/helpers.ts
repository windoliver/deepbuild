import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect } from 'vitest';
import {
  CARGO_ENV, DROP_WORLD, REPO, TIMEOUT, address, arr, dropScene, elementIds, isObject, obj, sceneOf, show,
  type Instancer, type JsonObject, type JsonValue,
} from '../1921/helpers.ts';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';

export * from '../1921/helpers.ts';

export const CRITERIA = {
  1: '#4305.e831768e',
  2: '#4305.6c2f3606',
  3: '#4305.f6dc31df',
  4: '#4305.546cfb95',
  5: '#4305.48ea2972',
  6: '#4305.39f48c8c',
} as const;

const MIB = 1024 * 1024;
export const PLAY_STEPS = 1200;
export const PLAY_SPAN = '10s';

export function mergeBase(): string {
  return execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
}

interface BaseBins { show: string; physics: string; error: string }
let baseBins: BaseBins | undefined;
function buildBase(): BaseBins {
  if (baseBins) return baseBins;
  const sha = mergeBase();
  const dir = join(REPO, 'target', 'acceptance-4305-base', sha.slice(0, 12));
  const done = join(dir, '.exported');
  if (!existsSync(done)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const tar = join(dir, '..', `${sha.slice(0, 12)}.tar`);
    execFileSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO });
    execFileSync('tar', ['-xf', tar, '-C', dir]);
    rmSync(tar, { force: true });
    writeFileSync(done, sha);
  }
  const target = join(dir, 'target');
  const env: NodeJS.ProcessEnv = { ...process.env, ...CARGO_ENV };
  delete env['CARGO_TARGET_DIR'];
  const r = spawnSync('cargo', ['build', '--locked', '-p', 'deep-show', '--bin', 'deep-show', '-p', 'deep-physics-rapier', '--bin', 'deep-physics', '--target-dir', target], {
    cwd: dir, env, encoding: 'utf8', maxBuffer: 256 * MIB,
  });
  const error = r.error ? r.error.message : r.status === 0 ? '' : (r.stderr ?? '').slice(-4000);
  baseBins = { show: join(target, 'debug', 'deep-show'), physics: join(target, 'debug', 'deep-physics'), error };
  return baseBins;
}
export function prebuildBase(): void {
  beforeAll(() => { buildBase(); }, TIMEOUT);
}
export function baseBin(which: 'show' | 'physics'): string {
  const b = buildBase();
  expect(b.error, `the merge base builds deep-show and deep-physics in target/acceptance-4305-base`).toBe('');
  return b[which];
}

export function rawPhysics(bin: string, calls: JsonObject[]): string {
  const r = spawnSync(bin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`${bin}: ${r.error.message}`);
  expect(r.status, `${bin} exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  return r.stdout ?? '';
}

export function playDrop(): JsonObject {
  const s = dropScene() as JsonObject & { transport: JsonObject };
  s.transport = { ...s.transport, span: PLAY_SPAN };
  return s;
}

export const COLUMNS = ['pos', 'rot'] as const;
export const SET = 'set';
export const arrayOf = (inst: Instancer, c: (typeof COLUMNS)[number]): string => `${DROP_WORLD}.${inst}.${c}`;
export const columnPath = (inst: Instancer, c: (typeof COLUMNS)[number]): string => `items/${SET}/params/columns/${inst}_${c}`;
export function withArraysRead(scene: JsonObject): JsonObject {
  const columns: JsonObject = {};
  for (const inst of ['boxes', 'balls'] as const) for (const c of COLUMNS) columns[`${inst}_${c}`] = { array: arrayOf(inst, c), as: 'f64', part: 'x' };
  const items = obj(scene['items'], 'scene items');
  return { ...scene, items: { ...items, [SET]: { id: SET, name: SET, order: 'z900', kind: 'marks@1', params: { mark: 'point', n: elementIds.length, columns, encode: { x: 10, y: 10 }, paint: { fill: { role: 'ink' } } } } } };
}

export const playBakeCall = (doc: string, world = DROP_WORLD): JsonObject => ({ call: 'play_bake', doc, world });
export const physicsBakeOfPlay = (scene: JsonObject): JsonObject => ({ call: 'bake', scene, world: DROP_WORLD, steps: PLAY_STEPS, frame_rate: [60, 1], track: [] });

export interface Baked { key: JsonValue; step_hashes: JsonValue; occurrences: JsonValue }
export function bakedOf(reply: JsonObject | undefined, what: string): Baked {
  expect(reply?.['ok'], `${what} answers ok: ${show(reply)}`).toBe(true);
  return { key: reply!['key']!, step_hashes: reply!['step_hashes']!, occurrences: reply!['occurrences']! };
}
export function keptOf(reply: JsonObject | undefined, what: string): Record<string, string[]> {
  expect(reply?.['ok'], `${what} answers ok: ${show(reply)}`).toBe(true);
  const k = obj(reply!['kept'], `${what}: kept`);
  const out: Record<string, string[]> = {};
  for (const [body, fields] of Object.entries(k)) out[body] = arr(fields, `${what}: kept.${body}`).map(String);
  return out;
}

type Elements = Map<number, string>;
function stepsOf(column: JsonValue | undefined, what: string): Map<number, Elements> {
  const c = obj(column, what);
  const out = new Map<number, Elements>();
  for (const s of arr(c['steps'], `${what}: steps`)) {
    const step = obj(s, `${what}: a step`);
    const els: Elements = new Map();
    for (const range of arr(step['values'], `${what}: step ${show(step['step'])} values`)) {
      const [start, list] = arr(range, `${what}: a range`);
      arr(list, `${what}: a range's elements`).forEach((e, i) => els.set(Number(start) + i, JSON.stringify(e)));
    }
    out.set(Number(step['step']), els);
  }
  return out;
}
export function columnDiffs(inst: Instancer, c: (typeof COLUMNS)[number], got: JsonValue | undefined, want: JsonValue | undefined): string[] {
  if (JSON.stringify(got) === JSON.stringify(want)) return [];
  const g = obj(got, `${arrayOf(inst, c)} here`);
  const w = obj(want, `${arrayOf(inst, c)} at the merge base`);
  if (g['data'] !== w['data']) return [`${arrayOf(inst, c)}: output ${inst}: its column as built differs from the merge base's`];
  const gs = stepsOf(g, `${arrayOf(inst, c)} here`);
  const ws = stepsOf(w, `${arrayOf(inst, c)} at the merge base`);
  const steps = [...new Set([...gs.keys(), ...ws.keys()])].sort((a, b) => a - b);
  for (const k of steps) {
    const a = gs.get(k) ?? new Map();
    const b = ws.get(k) ?? new Map();
    const rows = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => x - y);
    const row = rows.find((r) => a.get(r) !== b.get(r));
    if (row === undefined) continue;
    const id = elementIds[row];
    return [`${arrayOf(inst, c)}: output ${inst}, body ${id === undefined ? `row ${row}` : address(inst, id)}: step ${k} writes ${a.get(row) ?? 'nothing'}, the merge base writes ${b.get(row) ?? 'nothing'}`];
  }
  return [`${arrayOf(inst, c)}: output ${inst}: the column differs from the merge base's outside its steps: here ${show(got).slice(0, 300)}`];
}

export const VELOCITY_BODY = 'balls#1000';
export const READOUT = 'fall';
export const READ_FRAMES = [0, 1, 6, 30, 120, 299];
function dropItemsWithoutSun(): Record<string, JsonObject> {
  const items: Record<string, JsonObject> = {};
  for (const [k, v] of Object.entries(obj(dropScene()['items'], 'drop items'))) {
    if (k === 'sun') continue;
    const { id: _i, name: _n, order: _o, ...rest } = obj(v, k);
    items[k] = rest as JsonObject;
  }
  return items;
}
function dropWorlds(outputs: JsonObject): JsonObject {
  const worlds = obj(dropScene()['worlds'], 'drop worlds');
  const drop = obj(worlds[DROP_WORLD], 'drop');
  return { [DROP_WORLD]: { ...drop, outputs: { ...obj(drop['outputs'], 'outputs'), ...outputs } } };
}
export function velocityReadoutScene(): JsonObject {
  const items = dropItemsWithoutSun();
  items['vy'] = { kind: 'overlay.text@1', params: { anchor: 'corner', role: 'readout', template: '{value/1}' } };
  return sceneOf('Drop', '5s', items, dropWorlds({ [READOUT]: { from: VELOCITY_BODY, read: 'velocity', to: 'vy' } }));
}
export const READING_ARRAY = `${DROP_WORLD}.${VELOCITY_BODY}.velocity`;
export function velocityReadingScene(): JsonObject {
  const s = dropScene();
  const items = obj(s['items'], 'drop items');
  return { ...s, items: { ...items, probe: { id: 'probe', name: 'probe', order: 'z901', kind: 'marks@1', params: { mark: 'point', n: 1, columns: { y: { array: READING_ARRAY, as: 'f64', part: 'y' } }, encode: { x: 10, y: { column: 'y' } }, paint: { fill: { role: 'ink' } } } } } };
}
export const ONE_ELEMENT = 'boxes#1000';
export function oneOutputScene(): JsonObject {
  const s = playDrop();
  const items = obj(s['items'], 'drop items');
  const drop = obj(obj(s['worlds'], 'drop worlds')[DROP_WORLD], 'drop');
  return {
    ...s,
    items: { ...items, marker: { id: 'marker', name: 'marker', order: 'z902', kind: 'mark.box@1', params: { size: [0.5, 0.5, 0.5] }, material: 'box_mat' } },
    worlds: { [DROP_WORLD]: { ...drop, outputs: { one: { from: ONE_ELEMENT, read: 'pose', to: 'items/marker/at' } } } },
  };
}

export type Planted4305 = 'play_bake_drops_read_body' | 'play_bake_keeps_every_body' | 'play_bake_poses_only';
export const plantedIn = (sc: JsonObject, planted?: Planted4305): JsonObject => (planted ? { ...sc, planted } : sc);

export interface Task { id: string; command: string[]; targets: Record<string, number> }
export const PLAY_TASK: Task = {
  id: 'physics-play-bake', command: ['node', 'benchmarks/physics.mjs', 'play-bake'],
  targets: { play_bake_peak_mb: 500, play_bake_ratio: 2, play_bake_600_peak_mb: 300 },
};
interface Bench {
  validateBudgets: (current: unknown, base: unknown) => void;
  judgeTargets: (budget: unknown, cwd: string) => JsonObject;
  fingerprint: () => unknown;
  judgeLimit: (o: unknown) => { status: string; reason?: string };
}
const bench = async (): Promise<Bench> => (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
const sameTargets = (a: JsonValue | undefined, b: Record<string, number>): boolean =>
  isObject(a) && Object.keys(a).length === Object.keys(b).length && Object.entries(b).every(([k, v]) => a[k] === v);
export function taskEntry(id: string): JsonObject | undefined {
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
  return arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === id);
}
export async function recordFailures(task: Task, criterion: string): Promise<string[]> {
  const f: string[] = [];
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
  const entry = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === task.id);
  if (!entry) return [`benchmarks/budgets.json has no task ${task.id}`];
  if (JSON.stringify(entry['command']) !== JSON.stringify(task.command)) f.push(`${task.id} runs ${show(entry['command'])}, not ${show(task.command)}`);
  if (!sameTargets(entry['targets'], task.targets)) f.push(`${task.id} holds ${show(entry['targets'])}, not the issue's numbers ${show(task.targets)}`);
  if (entry['margin'] !== 0.5) f.push(`${task.id} compares with the merge base at margin ${show(entry['margin'])}, not the lane's 0.5`);
  if (!Array.isArray(entry['criteria']) || !entry['criteria'].includes(criterion)) f.push(`${task.id} doesn't name ${criterion} among its criteria, so the budget window never measures it`);
  if (!/#4305\b/.test(String(entry['initialReason'] ?? ''))) f.push(`${task.id}'s initialReason doesn't name #4305`);
  const base = budgetsShownAt(REPO, mergeBase());
  if (base.status !== 0) return [...f, `the merge base's benchmarks/budgets.json: ${base.stderr}`];
  try { (await bench()).validateBudgets(current, JSON.parse(base.stdout)); } catch (e) { f.push(`the lane's validator refuses budgets.json against the merge base's: ${String(e)}`); }
  return f;
}
export async function judgeTask(task: Task): Promise<JsonObject> {
  return (await bench()).judgeTargets(task, REPO);
}
export const load = (): number => loadavg()[0]!;
export async function standing(loads: { start: number; end: number }): Promise<{ status: string; reason: string }> {
  const b = await bench();
  const r = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: b.fingerprint(), loads: Array.from({ length: 5 }, () => loads) });
  return { status: r.status, reason: r.reason ?? '' };
}
