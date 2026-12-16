import { spawnSync } from 'node:child_process';
import { accessSync, constants, copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';

export const AC = {
  1: 'AC1 #1547.8513ec3d',
  2: 'AC2 #1547.40f7fb74',
  3: 'AC3 #1547.67ce87e1',
  4: 'AC4 #1547.cbcf2aba',
  5: 'AC5 #1547.b8fe838e',
  6: 'AC6 #1547.ca14642b',
  7: 'AC7 #1547.77bd5b50',
} as const;

export const SLOW = 1_800_000;
export const KIT_BUDGET_MS = 5 * 60 * 1000;
export const DEPTH = 60;
export const SEEDS = 32;
export const ALPHA = 'agent:thread-alpha';
export const NOT_PASSING = ['FAIL', 'INCONCLUSIVE'];
const VERDICTS = ['PASS', 'INCONCLUSIVE', 'BLOCKED', 'INVALID', 'FAIL'];

export function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export const brief = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? 'undefined').slice(0, n);
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${brief(value, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${brief(value, 600)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${brief(value, 200)}`).toBe(true);
  return value as number;
}
export function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${brief(value, 600)}`).toBe('string');
  return value as string;
}
export function strs(value: JsonValue | undefined, what: string): string[] {
  return arr(value, what).map((v, i) => str(v, `${what}[${i}]`));
}

function executable(path: string): boolean {
  try { accessSync(path, constants.X_OK); return true; } catch { return false; }
}
const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');

export function useShow(): () => string {
  let dir = '';
  let bin = '';
  let error = '';
  beforeAll(() => {
    const supplied = process.env['DEEP_BIN_DIR'];
    if (supplied !== undefined) {
      bin = join(resolve(supplied), SHOW);
      if (!executable(bin)) error = `DEEP_BIN_DIR holds no ${SHOW} to run`;
      return;
    }
    const args = ['build', '--locked', '--bin', SHOW];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', ...process.env } });
    if (r.error) { error = `cargo could not run: ${r.error.message}`; return; }
    if (r.status !== 0) { error = `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished/.test(l)).join('\n')}`; return; }
    dir = mkdtempSync(join(tmpdir(), 'deep-1547-bin-'));
    bin = join(dir, SHOW);
    copyFileSync(join(targetDir(), 'debug', SHOW), bin);
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `${SHOW} is built`).toBe('');
    return bin;
  };
}

export function useFolder(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1547-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export interface KitOptions { modules?: string[]; parts?: string[]; seed?: number; sequences?: number; replay?: string }
export interface Failure { code: string; [field: string]: JsonValue }
export interface PartResult { part: string; verdict: string; declared: number; ran: number; cases: JsonObject[]; failures: Failure[]; stats: JsonObject; raw: JsonObject }
export interface ModuleResult { module: string; verdict: string; parts: PartResult[]; failures: Failure[] }
export interface KitResult { verdict: string; modules: ModuleResult[]; corpus: string[]; ms: number }

function verdictOf(value: JsonValue | undefined, what: string): string {
  const v = str(value, what);
  expect(VERDICTS, `${what} is one of ${VERDICTS.join(', ')}`).toContain(v);
  return v;
}
function failureOf(value: JsonValue | undefined, what: string): Failure {
  const o = obj(value, what);
  str(o['code'], `${what}.code`);
  return o as Failure;
}
function partOf(value: JsonValue, what: string): PartResult {
  const o = obj(value, what);
  return {
    part: str(o['part'], `${what}.part`), verdict: verdictOf(o['verdict'], `${what}.verdict`),
    declared: num(o['declared'], `${what}.declared`), ran: num(o['ran'], `${what}.ran`),
    cases: arr(o['cases'], `${what}.cases`).map((c, i) => obj(c, `${what}.cases[${i}]`)),
    failures: arr(o['failures'] ?? [], `${what}.failures`).map((f, i) => failureOf(f, `${what}.failures[${i}]`)),
    stats: isObject(o['stats']) ? o['stats'] : {},
    raw: o,
  };
}

export function kit(bin: string, evidence: string, options: KitOptions, planted?: string, timeoutMs = SLOW): KitResult {
  const r = kitWithin(bin, evidence, options, planted, timeoutMs);
  expect(r, `${SHOW} run ${brief(options, 400)} finished within ${Math.round(timeoutMs / 1000)} s`).not.toBeNull();
  return r!;
}

export function kitWithin(bin: string, evidence: string, options: KitOptions, planted: string | undefined, timeoutMs: number): KitResult | null {
  const call: JsonObject = { call: 'kit' };
  for (const [k, v] of Object.entries(options)) if (v !== undefined) call[k] = v as JsonValue;
  const scenario: JsonObject = { evidence, calls: [call] };
  if (planted !== undefined) scenario['planted'] = planted;
  const began = performance.now();
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 * 1024, timeout: timeoutMs, killSignal: 'SIGKILL' });
  const ms = performance.now() - began;
  const label = `${SHOW} run ${brief(call, 400)}${planted ? ` planted ${planted}` : ''}`;
  if ((r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') return null;
  if (r.error) throw Error(`${label}: ${r.error.message}`);
  expect(r.status, `${label} exited 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1000)}; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${label}: the answer`);
  expect(answer['ok'], `${label} accepted the scenario: ${brief(answer, 2000)}`).toBe(true);
  const replies = arr(answer['replies'], `${label}: replies`);
  expect(replies.length, `${label}: one reply`).toBe(1);
  const reply = obj(replies[0], `${label}: the kit's reply`);
  const modules = arr(reply['modules'], 'the kit: modules').map((m, i) => {
    const o = obj(m, `the kit: modules[${i}]`);
    const name = str(o['module'], `the kit: modules[${i}].module`);
    return {
      module: name, verdict: verdictOf(o['verdict'], `${name}.verdict`),
      parts: arr(o['parts'], `${name}.parts`).map((p, j) => partOf(p, `${name}.parts[${j}]`)),
      failures: arr(o['failures'] ?? [], `${name}.failures`).map((f, j) => failureOf(f, `${name}.failures[${j}]`)),
    };
  });
  return { verdict: verdictOf(reply['verdict'], 'the kit: verdict'), modules, corpus: strs(reply['corpus'] ?? [], 'the kit: corpus'), ms };
}

export function moduleOf(r: KitResult, name: string): ModuleResult {
  const m = r.modules.find((x) => x.module === name);
  expect(m, `the kit's report holds module ${name}; it holds ${r.modules.map((x) => x.module).join(', ')}`).toBeDefined();
  return m!;
}
export function cleanRebuildOf(m: ModuleResult): PartResult {
  const p = m.parts.find((x) => x.part === 'clean_rebuild');
  expect(p, `${m.module} ran clean_rebuild; it ran ${m.parts.map((x) => x.part).join(', ')}`).toBeDefined();
  return p!;
}
export function failuresIn(m: ModuleResult): Failure[] {
  return [
    ...m.failures,
    ...m.parts.flatMap((p) => [...p.failures, ...p.cases.flatMap((c) => (isObject(c['failure']) ? [c['failure'] as Failure] : []))]),
  ];
}

export function mentions(f: Failure, value: JsonValue): boolean {
  const same = (v: JsonValue | undefined): boolean => JSON.stringify(v) === JSON.stringify(value);
  return Object.entries(f).some(([k, v]) => k !== 'code' && (same(v) || (Array.isArray(v) && v.some(same))));
}
export function failureNaming(list: readonly Failure[], code: string, fields: JsonObject, names: readonly JsonValue[], what: string): Failure {
  const found = list.filter((f) => f.code === code
    && Object.entries(fields).every(([k, v]) => JSON.stringify(f[k]) === JSON.stringify(v))
    && names.every((n) => mentions(f, n)));
  expect(found.length, `${what}: a failure ${code} with ${brief(fields, 300)} naming ${brief(names, 300)}; the failures are ${brief(list, 3000)}`).toBeGreaterThan(0);
  return found[0]!;
}

export const caseSeeds = (p: PartResult): number[] => p.cases.map((c, i) => num(c['seed'], `${p.part}.cases[${i}].seed`));

export function depthOf(m: ModuleResult): number {
  const p = cleanRebuildOf(m);
  const depth = num(p.stats['depth'], `${m.module}: clean_rebuild stats.depth, the steps each sequence holds`);
  expect(Number.isInteger(depth) && depth >= 1, `${m.module}: the depth ${depth} is a whole number of steps`).toBe(true);
  return depth;
}
export function shortSequences(m: ModuleResult): string[] {
  const p = cleanRebuildOf(m);
  const depth = p.stats['depth'];
  if (typeof depth !== 'number') return [`${m.module}: clean_rebuild names no depth in its stats: ${brief(p.stats, 400)}`];
  const out: string[] = [];
  p.cases.forEach((c, i) => {
    if (c['steps'] !== depth) out.push(`${m.module}: sequence ${brief(c['seed'] ?? i)} played ${brief(c['steps'])} steps, not the depth ${depth} its record names`);
  });
  return out;
}

export function reusedNodes(value: JsonValue | undefined, what: string): number {
  return num(obj(value, `${what}.reused`)['nodes'], `${what}.reused.nodes`);
}
export function reuseRuleBroken(m: ModuleResult): string[] {
  const p = cleanRebuildOf(m);
  const reused = reusedNodes(p.stats['reused'], `${m.module}: clean_rebuild stats`);
  const named = failuresIn(m).filter((f) => f.code === 'nothing_reused' && f['module'] === m.module);
  if (reused === 0 && !NOT_PASSING.includes(m.verdict)) return [`${m.module} reused no node yet reads ${m.verdict}`];
  if (reused === 0 && named.length === 0) return [`${m.module} reused no node and no nothing_reused failure names it: ${brief(failuresIn(m), 1500)}`];
  if (reused > 0 && named.length > 0) return [`${m.module} reused ${reused} nodes yet a nothing_reused failure names it`];
  return [];
}

export interface Frame { step: number; built: string[]; reused: string[]; meshes: JsonObject }
export function framesOf(c: JsonObject, what: string): Frame[] {
  return arr(c['frames'], `${what}.frames`).map((f, i) => {
    const o = obj(f, `${what}.frames[${i}]`);
    return {
      step: num(o['step'], `${what}.frames[${i}].step`),
      built: strs(o['built'], `${what}.frames[${i}].built`),
      reused: strs(o['reused'], `${what}.frames[${i}].reused`),
      meshes: obj(o['meshes'], `${what}.frames[${i}].meshes`),
    };
  });
}
export function meshOf(f: Frame, item: string): JsonValue {
  const hash = f.meshes[item];
  expect(hash !== undefined && hash !== null && hash !== '', `the frame at step ${f.step} holds ${item}'s mesh hash: ${brief(f.meshes, 600)}`).toBe(true);
  return hash!;
}
export function onlyCase(p: PartResult, what: string): JsonObject {
  expect(p.cases.length, `${what}: one replayed sequence`).toBe(1);
  return p.cases[0]!;
}
export const buildsOf = (frames: readonly Frame[], item: string, fromStep: number): number =>
  frames.filter((f) => f.step >= fromStep && f.built.includes(item)).length;

export const DOC_ID = '01jb1547z00000000000000001';
export const SHARED_PARAMS: JsonObject = { size: [1, 1, 1], uv_scale: 1 };
export const CURVE_POINTS = [[-2, 0, 2], [0, 0, 3], [2, 0, 2]];
export const MOVED_POINTS = [[-2, 0, 2], [0, 0.5, 3], [2, 0, 2]];

export function sceneDoc(points: JsonValue[] = CURVE_POINTS): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [4, 4, 6], target: [0, 0.5, 0], fov: 40 } },
    a: { kind: 'slab@1', params: { ...SHARED_PARAMS }, at: { pos: [-1.5, 0, 0] } },
    b: { kind: 'slab@1', params: { ...SHARED_PARAMS }, at: { pos: [1.5, 0, 0] } },
    line: { kind: 'curve@1', params: { points, mode: 'linear' } },
    rail: { kind: 'extrude@1', params: { outline: [[0, -0.05], [0.1, -0.05], [0.1, 0.05], [0, 0.05]], along: { curve: 'line', range: [0, 1], rings: 16 } } },
  };
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: `a${order++}`, layer: 'alpha-main', ...item };
  return {
    format: 1, profile: 'scene', title: 'Two shared slabs and a rail', description: 'Two slabs with equal builder params and an extrude swept along a linear curve.',
    size: [480, 360], camera: 'cam', id: DOC_ID, requires: { modules: { scene3d: '^1' } },
    layers: {
      'you-main': { writer: 'you:you', title: 'You', order: 'a0' },
      'alpha-main': { writer: ALPHA, title: 'Alpha', order: 'a1' },
      'bravo-main': { writer: 'agent:thread-bravo', title: 'Bravo', order: 'a2' },
    },
    items: withIds,
  };
}

export const setOp = (id: string, path: string, value: JsonValue): JsonObject => ({ op: 'set', id, path: `items/${id}/${path}`, value });
export const patch = (n: number, ops: JsonObject[]): JsonObject => ({ patch: `01JB1547P${String(n).padStart(17, '0')}`, doc: DOC_ID, base: 0, reason: 'a #1547 step', ops });

export function writeReplay(dir: string, name: string, seed: number, document: JsonObject, patches: JsonObject[]): string {
  const file = join(dir, `${name}.json`);
  writeFileSync(file, JSON.stringify({ module: 'scene3d', part: 'clean_rebuild', seed, document, patches: patches.map((p) => ({ writer: ALPHA, patch: p })) }));
  return file;
}

export function loadReading(): string {
  const [one] = loadavg();
  return `load ${one!.toFixed(1)} on ${cpus().length} cores`;
}
export const overloaded = (): boolean => loadavg()[0]! >= cpus().length;
