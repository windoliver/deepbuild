import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 1_200_000;
export const AC = {
  1: 'AC1 #1362.ae8fe414', 2: 'AC2 #1362.d78139d3', 3: 'AC3 #1362.a46f60cb', 4: 'AC4 #1362.83f94e55', 5: 'AC5 #1362.2bac1a74', 6: 'AC6 #1362.7b270be7',
} as const;

export const ENTRY = join('packages', 'jobs', 'import', 'geo', 'geo.mjs');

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

export interface Answer { outputs?: Record<string, Buffer>; refused?: string }
export function runGeoTool(params: JsonObject, inputs: JsonObject): Answer {
  const path = join(REPO, ENTRY);
  expect(existsSync(path), `the geo import tool's entry ${ENTRY} exists`).toBe(true);
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: tmpdir() };
  const run = spawnSync(process.execPath, [path], { cwd: dirname(path), env, input: `${JSON.stringify({ params, inputs })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000, killSignal: 'SIGKILL' }); // deadline: turns a hung import into a failure
  const name = `node ${ENTRY}`;
  expect(run.error, `${name} ran`).toBeUndefined();
  expect(run.status, `${name} exited 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  if (typeof answer['refused'] === 'string') return { refused: answer['refused'] };
  const outputs = obj(answer['outputs'], `${name}: outputs`);
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, Buffer.from(String(v), 'base64')])) };
}

export function importGeojson(file: Buffer, key: string, from = 2000, to = 2010): Answer {
  return runGeoTool({ from: 'geojson', files: [{ file: sha256(file), from, to }], key }, { file: [file.toString('base64')] });
}
export function shapesOf(answer: Answer, what: string): Buffer {
  expect(answer.refused, `${what} imports, not refused: ${answer.refused ?? ''}`).toBeUndefined();
  const bytes = answer.outputs?.['shapes'];
  expect(bytes, `${what} writes the output shapes; it wrote ${Object.keys(answer.outputs ?? {}).join(', ')}`).toBeDefined();
  return bytes!;
}
export function refusalOf(answer: Answer, what: string): string {
  expect(answer.refused, `${what} is refused; it imported and wrote ${Object.keys(answer.outputs ?? {}).join(', ')}`).toBeDefined();
  return answer.refused!;
}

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
  const run = spawnSync(bin, [command], { cwd: REPO, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL' }); // deadline: turns a hung renderer into a failure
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
  const dir = mkdtempSync(join(tmpdir(), 'deep-1362-'));
  stores.push(dir);
  for (const bytes of assets) writeFileSync(join(dir, sha256(bytes)), bytes);
  return dir;
}
export function removeStores(): void {
  for (const dir of stores.splice(0)) rmSync(dir, { recursive: true, force: true });
}
