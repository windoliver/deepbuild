import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const BIN = 'deep-gpu';
const BUILD = ['cargo', 'build', '--locked', '--bin', BIN];
const WRITER = 'agent:alpha';

export function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
export const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer checks and draws operators on macOS's Metal device; this is ${process.platform}`);
}
export function none(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}
export function failsNaming(problems: readonly string[], name: string, what: string): void {
  expect(problems.length, `${what} must fail this suite's check, but the check found nothing wrong`).toBeGreaterThan(0);
  expect(problems.some((p) => p.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${problems.join('\n  ')}`).toBe(true);
}

const targetDir = (): string => (process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target'));

export function useBin(): () => string {
  let dir = '';
  let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-429-classes-bin-'));
    const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
    const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--wait', '120', '--', join(REPO, 'scripts', 'lease'), ...BUILD], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.error) error = `BLOCKED: the build could not start: ${r.error.message}`;
    else if (r.status !== 0) error = `BLOCKED: ${BUILD.join(' ')} through scripts/throttle.mjs build exits ${String(r.status)}:\n${`${r.stdout}\n${r.stderr}`.split('\n').filter((l) => !/Compiling|Blocking waiting|Finished|Downloaded|Downloading|Updating/.test(l)).join('\n').slice(-4000)}`;
    else {
      copyFileSync(join(targetDir(), 'debug', BIN), join(dir, BIN));
      error = '';
    }
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the binary builds: ${BUILD.join(' ')}`).toBe('');
    return join(dir, BIN);
  };
}

export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-429-classes-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function run(bin: string, out: string, calls: JsonObject[], planted?: string): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  const timedOut = r.error !== undefined && (r.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  expect(timedOut, `${BIN} ${args.join(' ')} finished within 15 minutes`).toBe(false);
  if (r.error) throw Error(`${BIN} ${args.join(' ')}: ${r.error.message}`);
  const stdout = r.stdout ?? '';
  expect(r.status, `${BIN} ${args.join(' ')} exited 0; stdout: ${stdout.slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${BIN} run: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${BIN} run: the answer`);
  expect(answer['ok'], `${BIN} run accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], `${BIN} run: replies`);
  expect(replies.length, `${BIN} run: one reply per call`).toBe(calls.length);
  for (const reply of replies) {
    if (reply['code'] === 'unsupported_platform' || reply['code'] === 'no_device') inconclusive(`${BIN} answered ${String(reply['code'])}: ${shown(reply)}`);
  }
  return replies;
}

export function issuesOf(reply: JsonObject): JsonObject[] {
  return Array.isArray(reply['issues']) ? (reply['issues'] as JsonValue[]).filter(isObject) : [];
}

export const checkCall = (operator: JsonObject): JsonObject => ({ call: 'check_operator', operator });

export const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });

export function computeOperator(id: string, inputs: JsonObject, steps: JsonObject, extra: JsonObject = {}): JsonObject {
  return {
    id, kind: 'compute', origin: 'composed', about: `The #429 class fixture ${id}.`, inputs, steps,
    outputs: { out: { storage: { type: 'u32', count: 64 } } }, elements: 64, workgroup: 64, cost: { ns_per_element: 100_000 }, ...extra,
  };
}

export function passParams(about: string, steps: JsonObject, out: string, extra: JsonObject = {}): JsonObject {
  return {
    origin: 'composed', about, inputs: {}, steps, outputs: { color: out, blend: 'add' },
    chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look', ...extra,
  };
}
export const passOperator = (id: string, params: JsonObject): JsonObject => ({ id, kind: 'pass', ...params });
export const passItem = (params: JsonObject): JsonObject => ({ kind: 'gpu.pass@1', params });

export const LOOK: JsonObject = {
  id: 'look-429-classes', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #429 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export function scenePayload(title: string, size: Size, items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #429 acceptance fixture.`, size, camera: 'cam',
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, items: withIds,
  };
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const p = join(dir, `${name}.json`);
  writeFileSync(p, JSON.stringify(value));
  return p;
}
export const canonicalCall = (doc: string, size: Size): JsonObject =>
  ({ call: 'canonical', look: LOOK, writer: WRITER, doc, size, frame: 61, fps: 60, purpose: 'render_back' });
