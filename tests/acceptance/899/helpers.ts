import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 1_800_000;
export const AC = {
  1: 'AC1 #899.938f37c6', 2: 'AC2 #899.c69f894a', 3: 'AC3 #899.a79782e1', 4: 'AC4 #899.1eff00e1', 5: 'AC5 #899.1a484e52',
  6: 'AC6 #899.ec5a91c2', 7: 'AC7 #899.8ffdcb0a', 8: 'AC8 #899.0128a95a', 9: 'AC9 #899.1be01b94', 10: 'AC10 #899.17d62d54',
} as const;

export const ENTRY = join('packages', 'jobs', 'import', 'geo', 'geo.mjs');
export const EXTENSION = join('packages', 'jobs', 'import', 'index.ts');
export const PLANT_ENV = 'DEEP_899_PLANT';
export type Planted = 'arcs_per_period' | 'anchor_centroid' | 'check_samples_regions';

export const show = (value: unknown, n = 1500): string => (JSON.stringify(value) ?? String(value)).slice(0, n);
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(typeof value === 'object' && value !== null && !Array.isArray(value), `${what} is an object, got ${show(value, 600)}`).toBe(true);
  return value as JsonObject;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${show(value, 600)}`).toBe(true);
  return value as JsonValue[];
}
export function num(value: JsonValue | undefined, what: string): number {
  expect(typeof value === 'number' && Number.isFinite(value), `${what} is a finite number, got ${show(value)}`).toBe(true);
  return value as number;
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}
export function kmSquared(message: string): number[] {
  return [...message.matchAll(/(\d+(?:\.\d+)?(?:e-?\d+)?)\s*km(?:²|2|\^2)/g)].map((m) => Number(m[1]));
}
export function plantedFails(failures: readonly string[], names: string, planted: Planted): void {
  expect(failures.length, `the planted ${planted} fails this criterion`).toBeGreaterThan(0);
  expect(failures.join('\n'), `the planted ${planted}'s failure names ${names}`).toContain(names);
}

export interface Answer { outputs?: Record<string, Buffer>; refused?: string; ms: number }
export function runGeoTool(params: JsonObject, inputs: JsonObject, planted?: Planted): Answer {
  const path = join(REPO, ENTRY);
  expect(existsSync(path), `the geo import tool's entry ${ENTRY} exists`).toBe(true);
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: tmpdir(), ...(planted ? { [PLANT_ENV]: planted } : {}) };
  const started = performance.now();
  const run = spawnSync(process.execPath, [path], { cwd: dirname(path), env, input: `${JSON.stringify({ params, inputs })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000, killSignal: 'SIGKILL' });
  const ms = performance.now() - started;
  const name = `node ${ENTRY}${planted ? ` with ${PLANT_ENV}=${planted}` : ''}`;
  expect(run.error, `${name} ran`).toBeUndefined();
  expect(run.status, `${name} exited 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  if (typeof answer['refused'] === 'string') return { refused: answer['refused'], ms };
  const outputs = obj(answer['outputs'], `${name}: outputs`);
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, Buffer.from(String(v), 'base64')])), ms };
}

export interface PeriodFile { bytes: Buffer; from: number; to: number }
export interface ShapeImport { params: JsonObject; inputs: JsonObject }
export function shapeImport(from: 'geojson' | 'topojson', files: PeriodFile[], fields: JsonObject): ShapeImport {
  return {
    params: { from, files: files.map((f) => ({ file: sha256(f.bytes), from: f.from, to: f.to })), ...fields },
    inputs: { file: files.map((f) => f.bytes.toString('base64')) },
  };
}
export const importShapes = (i: ShapeImport, planted?: Planted): Answer => runGeoTool(i.params, i.inputs, planted);

export function outputOf(answer: Answer, name: string, what: string): Buffer {
  expect(answer.refused, `${what} imports, not refused: ${answer.refused ?? ''}`).toBeUndefined();
  const bytes = answer.outputs?.[name];
  expect(bytes, `${what} writes the output ${name}; it wrote ${Object.keys(answer.outputs ?? {}).join(', ')}`).toBeDefined();
  return bytes!;
}
export const shapesOf = (answer: Answer, what: string): Buffer => outputOf(answer, 'shapes', what);
export const reportOf = (answer: Answer, what: string): JsonObject => obj(JSON.parse(outputOf(answer, 'report', what).toString('utf8')) as JsonValue, `${what}: the report`);
export function refusalOf(answer: Answer, what: string): string {
  expect(answer.refused, `${what} is refused`).toBeDefined();
  return answer.refused!;
}
const numberPattern = (n: number): string => (Number.isInteger(n) ? `${n}(?:\\.0+)?` : String(n).replace('.', '\\.'));
export const pairPattern = (a: number, b: number): RegExp => new RegExp(`[\\[(]\\s*${numberPattern(a)}\\s*,\\s*${numberPattern(b)}\\s*[\\])]`);

type CheckFn = (spec: unknown) => Promise<unknown>;
let registered: Promise<Record<string, CheckFn>> | undefined;
async function register(): Promise<Record<string, CheckFn>> {
  const checks: Record<string, CheckFn> = {};
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerCheck') return async (n: unknown, fn: unknown) => { if (typeof fn === 'function') checks[String(n)] = fn as CheckFn; };
      return async () => undefined;
    },
  });
  const plugin = (await import(pathToFileURL(join(REPO, EXTENSION)).href)) as { default: (d: unknown) => Promise<void> };
  await plugin.default(deep);
  return checks;
}
export type GeoCheck = 'geo.topology' | 'geo.within' | 'geo.labels';
export async function geoCheck(name: GeoCheck): Promise<CheckFn> {
  const checks = await (registered ??= register());
  expect(Object.keys(checks), `${EXTENSION} registers the check ${name}`).toContain(name);
  return checks[name]!;
}
export interface Verdict { passed: boolean; failures: string[] }
export async function runCheck(name: GeoCheck, params: JsonObject, inputs: Record<string, Buffer>, planted?: Planted): Promise<Verdict> {
  const check = await geoCheck(name);
  const spec = { kind: name, outputs: {}, job: { params, inputs: Object.fromEntries(Object.entries(inputs).map(([k, b]) => [k, b.toString('base64')])) } };
  const held = process.env[PLANT_ENV];
  if (planted) process.env[PLANT_ENV] = planted;
  else delete process.env[PLANT_ENV];
  try {
    const verdict = obj((await check(spec)) as JsonValue, `${name}'s verdict${planted ? ` with ${planted}` : ''}`);
    expect(['passed', 'failed'], `${name}'s outcome`).toContain(verdict['outcome']);
    const failures = arr(verdict['failures'] ?? [], `${name}'s failures`).map((f, i) => String(obj(f, `${name}'s failure ${i}`)['message']));
    return { passed: verdict['outcome'] === 'passed', failures };
  } finally {
    if (held === undefined) delete process.env[PLANT_ENV];
    else process.env[PLANT_ENV] = held;
  }
}
export const topology = (layer: Buffer, o: { tiles: boolean; area?: number }, planted?: Planted): Promise<Verdict> =>
  runCheck('geo.topology', { layer: sha256(layer), tiles: o.tiles, ...(o.area === undefined ? {} : { area: o.area }) }, { layer }, planted);
export const labels = (layer: Buffer, planted?: Planted): Promise<Verdict> => runCheck('geo.labels', { layer: sha256(layer) }, { layer }, planted);
export const within = (layer: Buffer, table: Buffer, rows: JsonObject, planted?: Planted): Promise<Verdict> =>
  runCheck('geo.within', { table: sha256(table), layer: sha256(layer), rows }, { layer, table }, planted);

const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
let renderer: string | undefined;
export function renderBin(): string {
  if (renderer) return renderer;
  const args = ['cargo', 'build', '--locked', '--bin', 'deep-canvas-render'];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.error, `scripts/lease ${args.join(' ')} ran`).toBeUndefined();
  expect(run.status, `scripts/lease ${args.join(' ')} built:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000)}`).toBe(0);
  renderer = join(targetDir(), 'debug', process.platform === 'win32' ? 'deep-canvas-render.exe' : 'deep-canvas-render');
  return renderer;
}
export function answers(command: 'geometry' | 'raster', inputs: JsonObject[]): JsonObject[] {
  const bin = renderBin();
  const run = spawnSync(bin, [command], { cwd: REPO, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(run.error, `deep-canvas-render ${command} ran`).toBeUndefined();
  expect(run.status, `deep-canvas-render ${command} exits 0: ${(run.stderr ?? '').slice(0, 2000)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `deep-canvas-render ${command}: one answer line per input line`).toBe(inputs.length);
  return out.map((l, i) => {
    const answer = obj(JSON.parse(l) as JsonValue, `deep-canvas-render ${command}: answer ${i}`);
    expect(answer['ok'], `deep-canvas-render ${command}: answer ${i} is accepted, got ${show(answer, 2500)}`).toBe(true);
    return answer;
  });
}

const stores: string[] = [];
export function storeOf(...assets: Buffer[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-899-'));
  stores.push(dir);
  for (const bytes of assets) writeFileSync(join(dir, sha256(bytes)), bytes);
  return dir;
}
export function removeStores(): void {
  for (const dir of stores.splice(0)) rmSync(dir, { recursive: true, force: true });
}
