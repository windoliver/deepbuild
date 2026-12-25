import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 1_200_000;
export const AC = {
  1: 'AC1 #1368.ddbc74b3', 2: 'AC2 #1368.9e2ab4ed', 3: 'AC3 #1368.0c9c583b', 4: 'AC4 #1368.217878ef', 5: 'AC5 #1368.09ac55b1', 6: 'AC6 #1368.209950c7',
} as const;

export const ENTRY = join('packages', 'jobs', 'import', 'geo', 'contour.mjs');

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
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}: ${failures.length} found:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}

export interface Answer { outputs?: Record<string, Buffer>; refused?: string }
export function runContourTool(params: JsonObject, inputs: JsonObject): Answer {
  const path = join(REPO, ENTRY);
  expect(existsSync(path), `the contour tool's entry ${ENTRY} exists`).toBe(true);
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: tmpdir() };
  const run = spawnSync(process.execPath, [path], { cwd: dirname(path), env, input: `${JSON.stringify({ params, inputs })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000, killSignal: 'SIGKILL' }); // deadline: turns a hung contour run into a failure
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

export interface Built { shapes: Buffer; report: JsonObject }
export function contourBuild(heights: Buffer, interval: number, what: string, index = 5): Built {
  const answer = runContourTool({ heights: sha256(heights), interval, index, smooth: 'none' }, { heights: [heights.toString('base64')] });
  expect(answer.refused, `${what} is contoured, not refused: ${answer.refused ?? ''}`).toBeUndefined();
  const shapes = answer.outputs?.['shapes'];
  const report = answer.outputs?.['report'];
  expect(shapes, `${what} writes the output shapes; it wrote ${Object.keys(answer.outputs ?? {}).join(', ')}`).toBeDefined();
  expect(report, `${what} writes the output report; it wrote ${Object.keys(answer.outputs ?? {}).join(', ')}`).toBeDefined();
  return { shapes: shapes!, report: obj(JSON.parse(report!.toString('utf8')) as JsonValue, `${what}: the report`) };
}

const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const built = new Map<string, string>();
export function binary(name: 'deep-canvas-render' | 'deep-gpu'): string {
  const held = built.get(name);
  if (held) return held;
  const args = ['cargo', 'build', '--locked', '--bin', name];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.error, `scripts/lease ${args.join(' ')} ran`).toBeUndefined();
  expect(run.status, `scripts/lease ${args.join(' ')} built:\n${(run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000)}`).toBe(0);
  const bin = join(targetDir(), 'debug', process.platform === 'win32' ? `${name}.exe` : name);
  built.set(name, bin);
  return bin;
}
export function rasters(inputs: JsonObject[]): JsonObject[] {
  const run = spawnSync(binary('deep-canvas-render'), ['raster'], { cwd: REPO, input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL' }); // deadline: turns a hung renderer into a failure
  expect(run.error, 'deep-canvas-render raster ran').toBeUndefined();
  expect(run.status, `deep-canvas-render raster exits 0: ${(run.stderr ?? '').slice(0, 2000)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, 'deep-canvas-render raster: one answer line per input line').toBe(inputs.length);
  return out.map((l, i) => {
    const answer = obj(JSON.parse(l) as JsonValue, `deep-canvas-render raster: answer ${i}`);
    expect(answer['ok'], `deep-canvas-render raster: answer ${i} is accepted, got ${show(answer, 2500)}`).toBe(true);
    return answer;
  });
}
export function gpuView(out: string, call: JsonObject, what: string): string {
  const run = spawnSync(binary('deep-gpu'), ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'view3d', frames: 1, fps: 30, capture: [0], targets: ['final'], ...call }] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL' }); // deadline: turns a hung GPU draw into a failure
  expect(run.error, `deep-gpu run for ${what} ran`).toBeUndefined();
  expect(run.status, `deep-gpu run for ${what} exits 0: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-gpu run for ${what}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `deep-gpu run for ${what}: the answer`);
  expect(answer['ok'], `deep-gpu run for ${what} refused the scenario: ${show(answer)}`).toBe(true);
  const reply = obj(arr(answer['replies'], `deep-gpu run for ${what}: replies`)[0], `deep-gpu run for ${what}: the reply`);
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what}: deep-gpu reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${show(reply)}`).toBeUndefined();
  const frame = obj(arr(reply['frames'], `${what}: frames`)[0], `${what}: frame 0`);
  expect(typeof frame['final'] === 'string' && /^[0-9a-f]{64}$/.test(frame['final']), `${what}: frame 0's final target is named by a SHA-256: ${show(frame)}`).toBe(true);
  return join(out, `${String(frame['final'])}.png`);
}

const dirs: string[] = [];
export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1368-'));
  dirs.push(dir);
  return dir;
}
export function removeDirs(): void {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}
