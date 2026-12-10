import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const BIN = 'deep-gpu';
export const ID = '#429.776136eb';

export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export function requireGpu(): void {
  if (process.platform !== 'darwin') blocked(`deep-gpu's operator check runs on the Metal device; no GPU on ${process.platform}`);
}

function cargoBuild(): string {
  const args = ['build', '--locked', '--bin', BIN];
  const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}

export function useBin(): () => string {
  let dir = '';
  let error = '';
  let bin = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-429-classes-bin-'));
    error = cargoBuild();
    bin = join(dir, BIN);
    if (error === '') copyFileSync(join(REPO, 'target', 'debug', BIN), bin);
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (error !== '') blocked(`the binary did not build: ${error}`);
    return bin;
  };
}

export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-429-classes-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function checkOperators(bin: string, out: string, operators: JsonObject[], planted?: string): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const input = `${JSON.stringify({ out, calls: operators.map((operator) => ({ call: 'check_operator', operator })) })}\n`;
  const r = spawnSync(bin, args, { cwd: REPO, input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const name = `${BIN} ${args.join(' ')}`;
  const stderr = r.stderr ?? '';
  if (r.status !== 0 && /adapter|no gpu|metal device/i.test(stderr)) blocked(`${name} found no GPU: ${stderr.slice(-1500)}`);
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${stderr.slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `${name} accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === operators.length, `${name}: one reply per call, got ${shown(replies)}`).toBe(true);
  return (replies as JsonValue[]).map((reply, i) => {
    expect(isObject(reply), `reply ${i} is an object: ${shown(reply)}`).toBe(true);
    const o = reply as JsonObject;
    if (o['code'] === 'unsupported_platform') blocked(`${name} reports unsupported_platform for ${String(operators[i]!['id'])}`);
    return o;
  });
}

const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
const constant = (value: JsonValue, type: string): JsonObject => step('const@1', { value, type });

export function pass(id: string, inputs: JsonObject, steps: JsonObject, color: string, determinism?: string): JsonObject {
  const op: JsonObject = {
    id, kind: 'pass', origin: 'composed', about: `The #429 class fixture ${id}.`, inputs, steps,
    outputs: { color, blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 100_000 }, fallback: 'look',
  };
  if (determinism !== undefined) op['determinism'] = determinism;
  return op;
}

const INTEGER_STEPS: JsonObject = {
  px: step('pixel@1'),
  k: constant([3, 5], 'vec2<u32>'),
  h: step('xor@1', { a: 'px', b: 'k' }),
  s: step('split@1', { x: 'h', pick: 'x' }),
  one: constant(1, 'u32'),
  bit: step('and@1', { a: 's', b: 'one' }),
};

export const MULTIPLY_STEP = 'm';
export const OBJECT_ID_INPUT = 'ids';

export const integerOnly = (determinism?: string): JsonObject =>
  pass('classes.integer@1', {}, INTEGER_STEPS, 'bit', determinism);

export const withF32Multiply = (determinism?: string): JsonObject =>
  pass('classes.f32_multiply@1', {}, { ...INTEGER_STEPS, half: constant(0.5, 'f32'), [MULTIPLY_STEP]: step('mul@1', { a: 'bit', b: 'half' }) }, MULTIPLY_STEP, determinism);

export const readingObjectId = (determinism?: string): JsonObject =>
  pass(
    'classes.object_id@1',
    { [OBJECT_ID_INPUT]: { type: 'texture<u32>', from: { texture: { target: { op: 'core', output: 'object_id' } } } } },
    {
      px: step('pixel@1'),
      pi: step('convert@1', { x: 'px', to: 'vec2<i32>' }),
      id: step('load@1', { tex: OBJECT_ID_INPUT, ixy: 'pi' }),
      one: constant(1, 'u32'),
      bit: step('and@1', { a: 'id', b: 'one' }),
    },
    'bit',
    determinism,
  );

const issuesOf = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []);
const ranOnGpu = (reply: JsonObject): boolean => isObject(reply['reached']) && reply['reached']['gpu'] === true;

export function acceptedAs(reply: JsonObject, operator: JsonObject, wantClass: string): string[] {
  const id = String(operator['id']);
  const problems: string[] = [];
  if (reply['outcome'] !== 'accepted') problems.push(`${id} is ${String(reply['outcome'])}, not accepted: ${shown(issuesOf(reply))}`);
  else if (!ranOnGpu(reply)) blocked(`${id} was accepted but never reached the GPU: ${shown(reply['reached'])}`);
  if (reply['class'] !== wantClass) problems.push(`${id} computes as ${shown(reply['class'])}, not ${wantClass}`);
  return problems;
}

export function refusedNotExact(reply: JsonObject, operator: JsonObject, names: { step?: string; input?: string }): string[] {
  const id = String(operator['id']);
  if (reply['outcome'] !== 'refused') return [`${id}, declared exact, is ${String(reply['outcome'])} as ${shown(reply['class'])}, not refused with not_exact`];
  const notExact = issuesOf(reply).filter((i) => i['code'] === 'not_exact');
  if (notExact.length === 0) return [`${id} is refused without not_exact: ${shown(issuesOf(reply))}`];
  const named = notExact.some((i) =>
    names.step !== undefined
      ? i['step'] === names.step
      : i['input'] === names.input || i['path'] === `inputs/${names.input}`,
  );
  return named ? [] : [`${id}'s not_exact names neither ${names.step !== undefined ? `step ${names.step}` : `input ${names.input}`}: ${shown(notExact)}`];
}
