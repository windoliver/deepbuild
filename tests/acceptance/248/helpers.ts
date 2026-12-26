import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { arr, inconclusive, isObject, num, obj, sha256, shown, str, type JsonObject, type JsonValue } from '../423/helpers.ts';
import { decodePng, encodeApng, look as sampledLook, type Image } from '../419/helpers.ts';

export { arr, encodeApng, inconclusive, isObject, num, obj, sha256, shown, str, type Image, type JsonObject, type JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #248.7d02c9e0',
  2: 'AC2 #248.912604db',
  3: 'AC3 #248.b43b4b62',
  4: 'AC4 #248.5c45e146',
  5: 'AC5 #248.ba353073',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`ray-traced light draws on macOS's Metal device; this is ${process.platform}`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly (string | RegExp)[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) {
    const hit = failures.some((f) => (typeof n === 'string' ? f.includes(n) : n.test(f)));
    expect(hit, `${what}: a failure names ${String(n)}; the failures were:\n  ${failures.slice(0, 40).join('\n  ')}`).toBe(true);
  }
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
}
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
const GPU_BUILD = ['-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-248-bin-'));
    const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', ...GPU_BUILD], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...cleanEnv(), CARGO_TARGET_DIR: TARGET } });
    const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
    if (r.status !== 0 && /no grant/i.test(said)) { error = `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}`; return; }
    if (r.status !== 0) { error = `scripts/lease cargo build --locked ${GPU_BUILD.join(' ')} failed: ${said}`; return; }
    copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (error.startsWith('INCONCLUSIVE: ')) inconclusive(error.slice('INCONCLUSIVE: '.length));
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-248-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export type Planted = 'uniform_light_pick' | 'reuse_previous_frame_samples' | 'window_reuse_at_rest' | 'unstable_split_order';
const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };

function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts-yes-no', HARDWARE_YES), ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 * 1024, timeout: 5_400_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export function runWithRays(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const [adapter, ...rest] = runGpu(bin, out, [{ call: 'adapter' }, ...calls], planted);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}, ray class ${shown(adapter!['ray_class'])}), so rays can't be drawn here`);
  return rest;
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${tilde(shown(reply))}`).toBeUndefined();
  const receipt = obj(reply['receipt'], `${what}: the receipt`);
  expect(str(receipt['light'], `${what}: receipt.light`), `${what}: the receipt names rays as the light that drew it`).toBe('rays');
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameAt(frames: JsonObject[], n: number, what: string): JsonObject {
  const f = frames.filter((x) => x['frame'] === n).at(-1);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export function samplesDrawn(frame: JsonObject, what: string): number {
  return num(obj(frame['samples'], `${what}: samples`)['drawn'], `${what}: samples.drawn`);
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Linear { width: number; height: number; at: (x: number, y: number) => [number, number, number] }
export function linearOf(out: string, frame: JsonObject, size: [number, number], what: string): Linear {
  const file = readNamed(out, frame['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y) => { const o = (y * size[0] + x) * 16; return [file.readFloatLE(o), file.readFloatLE(o + 4), file.readFloatLE(o + 8)]; } };
}
export function finalOf(out: string, frame: JsonObject, what: string): { png: Buffer; image: Image } {
  const png = readNamed(out, frame['final'], 'png', `${what}: the final target`);
  return { png, image: decodePng(png) };
}
export const luminance = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
export const fmt = (x: number): string => String(Number(x.toFixed(5)));

export interface LookOptions { live?: number; exportSamples?: number; history?: boolean; exposure?: number }
export function look(o: LookOptions = {}): JsonObject {
  return {
    ...sampledLook({ live: o.live ?? 1, export: o.exportSamples ?? 1 }),
    id: 'look-248', description: 'A #248 acceptance look.',
    ...(o.exposure === undefined ? {} : { exposure: o.exposure }),
    ...(o.history ? { history: { mode: 'antialias', window: 8 } } : {}),
  };
}
