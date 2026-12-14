import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';

export type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const shown = (v: unknown): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object, got ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
export function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array, got ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
export const clone = <T extends JsonValue>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: deep-gpu draws these frames on macOS's Metal device; this is ${process.platform}; this is not a pass`);
}

function cargoEnv(): NodeJS.ProcessEnv {
  const pinned = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  const path = existsSync(pinned) ? `${process.env['PATH'] ?? ''}${delimiter}${pinned}` : process.env['PATH'];
  return { ...process.env, PATH: path, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
}
const targetDir = (): string => { const t = process.env['CARGO_TARGET_DIR']; return t ? resolve(REPO, t) : join(REPO, 'target'); };
export function useDeepGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-149-ac5b-bin-'));
    const args = ['build', '--locked', '--bin', 'deep-gpu'];
    const r = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: cargoEnv() });
    if (r.error) error = `cargo could not run: ${r.error.message}`;
    else if (r.status !== 0) error = `cargo ${args.join(' ')} failed:\n${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
    else copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'deep-gpu builds: cargo build --locked --bin deep-gpu').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-149-ac5b-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL' });
  if (r.error) throw Error(`deep-gpu run: ${r.error.message}`);
  const said = `stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`;
  expect(r.status, `deep-gpu run exits 0 (${r.signal ?? 'no signal'}); ${said}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-gpu run answers one line; ${said}`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, 'deep-gpu run: its answer');
  expect(answer['ok'], `deep-gpu run accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'deep-gpu run: replies').map((x, i) => obj(x, `deep-gpu run: replies[${i}]`));
  expect(replies.length, 'deep-gpu run: one reply per call').toBe(calls.length);
  return replies;
}

export function shippedDrawingLook(): JsonObject {
  const look = obj(JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'notebook_pencil.json'), 'utf8')) as JsonValue, 'the shipped notebook_pencil look');
  expect(look['basis'], 'the shipped notebook_pencil look is a drawing look').toBe('drawing');
  return look;
}

export const SIZE: [number, number] = [320, 180];
export const FPS = 12;
export const PLAYED = 24;
export const SOUGHT = [23, 13, 6] as const;

export const film2d = (doc: JsonObject, look: JsonObject, from: number, frames: number): JsonObject =>
  ({ call: 'film2d', doc, look, fps: FPS, from, frames, hash: true });

export function writeDoc(dir: string, name: string, doc: JsonObject): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}
export const view3d = (doc: string, look: JsonObject, from: number, frames: number): JsonObject =>
  ({ call: 'view3d', doc, look, size: SIZE, fps: FPS, from, frames });

export function frameHashes(reply: JsonObject): Map<number, string> | string {
  if (reply['code'] !== undefined) return `refused: ${shown(reply)}`;
  const out = new Map<number, string>();
  if (!Array.isArray(reply['frames'])) return `answered no frames: ${shown(reply)}`;
  for (const f of reply['frames']) {
    if (!isObject(f) || typeof f['frame'] !== 'number' || typeof f['pixel_hash'] !== 'string') return `a frame row without its frame and pixel_hash: ${shown(f)}`;
    out.set(f['frame'], f['pixel_hash']);
  }
  return out;
}
