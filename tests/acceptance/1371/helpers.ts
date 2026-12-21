import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #1371.0a8b9c3b', 2: 'AC2 #1371.eb2bec63', 3: 'AC3 #1371.87fdfad6', 4: 'AC4 #1371.5c88669f', 5: 'AC5 #1371.fc5f3c33',
  6: 'AC6 #1371.7912117a', 7: 'AC7 #1371.a3ab0394', 8: 'AC8 #1371.fb7c063a', 9: 'AC9 #1371.5b3f5aee',
} as const;

const PLANT_ENV = 'DEEP_1371_PLANT';
export type Planted = 'bilinear_grid' | 'fills_outside' | 'receipt_off_by_one' | 'lit_drape' | 'hidden_clamp';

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
  expect(failures, `${what}:\n  ${failures.slice(0, 20).join('\n  ')}`).toEqual([]);
}
export function plantedFails(failures: readonly string[], names: string, planted: Planted): void {
  expect(failures.length, `the planted ${planted} fails this criterion`).toBeGreaterThan(0);
  expect(failures.join('\n'), `the planted ${planted}'s failure names ${names}`).toContain(names);
}

const temps: string[] = [];
export function temp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), `deep-1371-${prefix}-`));
  temps.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}
export function putAsset(dir: string, bytes: Buffer): string {
  const path = join(dir, sha256(bytes));
  writeFileSync(path, bytes);
  return path;
}

export function withPlant<T>(planted: Planted | undefined, run: () => T): T {
  const held = process.env[PLANT_ENV];
  if (planted) process.env[PLANT_ENV] = planted;
  else delete process.env[PLANT_ENV];
  try {
    return run();
  } finally {
    if (held === undefined) delete process.env[PLANT_ENV];
    else process.env[PLANT_ENV] = held;
  }
}
const plantedEnv = (planted: Planted | undefined): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env[PLANT_ENV];
  return planted ? { ...env, [PLANT_ENV]: planted } : env;
};

const ENTRY = join('packages', 'jobs', 'import', 'geo', 'geo.mjs');
interface Answer { outputs?: Record<string, Buffer>; refused?: string }
export function runImport(params: JsonObject, inputs: JsonObject, planted?: Planted): Answer {
  const path = join(REPO, ENTRY);
  expect(existsSync(path), `the geo import tool's entry ${ENTRY} exists`).toBe(true);
  const env: NodeJS.ProcessEnv = { PATH: process.env['PATH'], HOME: tmpdir(), ...(planted ? { [PLANT_ENV]: planted } : {}) };
  const run = spawnSync(process.execPath, [path], { cwd: dirname(path), env, input: `${JSON.stringify({ params, inputs })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_200_000, killSignal: 'SIGKILL' });
  const name = `node ${ENTRY}${planted ? ` with ${PLANT_ENV}=${planted}` : ''}`;
  expect(run.error, `${name} ran`).toBeUndefined();
  expect(run.status, `${name} exited 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  if (typeof answer['refused'] === 'string') return { refused: answer['refused'] };
  const outputs = obj(answer['outputs'], `${name}: outputs`);
  return { outputs: Object.fromEntries(Object.entries(outputs).map(([k, v]) => [k, Buffer.from(String(v), 'base64')])) };
}
export function outputOf(answer: Answer, name: string, what: string): Buffer {
  expect(answer.refused, `${what} imports, not refused: ${answer.refused ?? ''}`).toBeUndefined();
  const bytes = answer.outputs?.[name];
  expect(bytes, `${what} writes the output ${name}; it wrote ${Object.keys(answer.outputs ?? {}).join(', ')}`).toBeDefined();
  return bytes!;
}
export const reportOf = (answer: Answer, what: string): JsonObject => obj(JSON.parse(outputOf(answer, 'report', what).toString('utf8')) as JsonValue, `${what}: the report`);

type Bin = 'deep-canvas-render' | 'deep-gpu' | 'deep-show';
const FEATURES: Record<Bin, string[]> = { 'deep-canvas-render': [], 'deep-gpu': [], 'deep-show': ['--no-default-features', '--features', 'full'] };
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));
const made = new Map<string, string>();
export function binary(name: Bin, release = false): string {
  const key = `${name}${release ? ' release' : ''}`;
  const known = made.get(key);
  if (known) return known;
  const args = ['cargo', 'build', '--locked', ...(release ? ['--release'] : []), '--bin', name, ...FEATURES[name]];
  const env: NodeJS.ProcessEnv = { ...plantedEnv(undefined), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', NO_COLOR: '1', PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
  expect(run.error, `scripts/lease ${args.join(' ')} ran`).toBeUndefined();
  const said = (run.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Updating|Locking/.test(l)).join('\n').slice(-4000);
  expect(run.status, `scripts/lease ${args.join(' ')} built:\n${said}`).toBe(0);
  const copy = join(temp('bin'), name);
  copyFileSync(join(targetDir(), release ? 'release' : 'debug', name), copy);
  made.set(key, copy);
  return copy;
}

function jsonLines(bin: string, args: string[], inputs: JsonValue[], planted: Planted | undefined, what: string): JsonObject[] {
  const run = spawnSync(bin, args, { cwd: REPO, env: plantedEnv(planted), input: `${inputs.map((i) => JSON.stringify(i)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 2_400_000, killSignal: 'SIGKILL' });
  const label = `${what}${planted ? ` with ${PLANT_ENV}=${planted}` : ''}`;
  expect((run.error as NodeJS.ErrnoException | undefined)?.code, `${label} finished within its timeout`).not.toBe('ETIMEDOUT');
  expect(run.error, `${label} ran`).toBeUndefined();
  expect(run.status, `${label} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${label}: one answer line per input line`).toBe(inputs.length);
  return out.map((l, i) => obj(JSON.parse(l) as JsonValue, `${label}: answer ${i}`));
}

export function render(command: 'geometry' | 'raster', inputs: JsonObject[], planted?: Planted): JsonObject[] {
  return jsonLines(binary('deep-canvas-render'), [command], inputs, planted, `deep-canvas-render ${command}`).map((answer, i) => {
    expect(answer['ok'], `deep-canvas-render ${command}: answer ${i} is accepted, got ${show(answer, 2500)}`).toBe(true);
    return answer;
  });
}

export function gpu(out: string, calls: JsonObject[], planted?: Planted, bin: string = binary('deep-gpu')): JsonObject[] {
  const [answer] = jsonLines(bin, ['run'], [{ out, calls }], planted, 'deep-gpu run');
  expect(answer!['ok'], `deep-gpu run accepted the scenario: ${show(answer, 3000)}`).toBe(true);
  const replies = arr(answer!['replies'], 'deep-gpu run: replies').map((r, i) => obj(r, `deep-gpu run: replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  return replies;
}

export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`these frames are drawn on macOS's Metal device; this is ${process.platform}`);
}
interface Load { load: number; cores: number }
export const loadNow = (): Load => ({ load: loadavg()[0]!, cores: availableParallelism() });

export type Rgb = [number, number, number];
export const codeOff = (a: readonly number[], b: readonly number[]): number => Math.max(...a.slice(0, 3).map((v, i) => Math.abs(v - b[i]!)));
export const hexRgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
