import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import type { Plane, Size } from './disk.ts';
import type { JsonObject, JsonValue } from './scene.ts';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: JsonValue | undefined): string => tilde((JSON.stringify(v) ?? 'undefined').slice(0, 1500));
const said = (r: SpawnSyncReturns<string>): string =>
  tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n')).slice(-4000);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is an array: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  return {
    ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES,
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}

export function requireMetal(): void {
  if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: these frames draw on macOS's Metal device; this is ${process.platform}; this is not a pass`);
}

const BUILD = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
export function useGpu(): () => string {
  let dir = ''; let error = 'not built';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2757-bin-'));
    const target = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
    const r = spawnSync(join(REPO, 'scripts', 'lease'), BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }) });
    if (r.status !== 0) { error = `${/no grant/i.test(said(r)) ? 'INCONCLUSIVE: the build never started: ' : ''}scripts/lease ${BUILD.join(' ')} failed: ${said(r)}`; return; }
    copyFileSync(join(target, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
    error = '';
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, 'deep-gpu builds').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2757-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

type Planted = 'lens_blooms_flat_view';
function replies(bin: string, out: string, calls: readonly JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [...calls] })}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.status, `${name} exits 0: ${said(r)}`).toBe(0);
  const answer = obj(JSON.parse(r.stdout.trim()) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const rows = arr(answer['replies'], `${name}: replies`).map((row, i) => obj(row, `${name}: replies[${i}]`));
  expect(rows.length, `${name}: one reply per call`).toBe(calls.length);
  return rows;
}
function preTone(out: string, reply: JsonObject, size: Size, what: string): Plane {
  expect(reply['code'], `${what} was drawn, not refused: ${shown(reply)}`).toBeUndefined();
  const hash = obj(arr(reply['frames'], `${what}: frames`).at(-1), `${what}: its frame`)['pre_tone'];
  expect(hash, `${what}: pre_tone is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.f32`));
  expect(createHash('sha256').update(file).digest('hex'), `${what}: pre_tone's file hashes to its name`).toBe(hash);
  expect(file.length, `${what}: pre_tone holds ${size[0]} × ${size[1]} RGBA f32 pixels`).toBe(size[0] * size[1] * 16);
  const luminance = (p: number): number => 0.2126 * file.readFloatLE(p * 16) + 0.7152 * file.readFloatLE(p * 16 + 4) + 0.0722 * file.readFloatLE(p * 16 + 8);
  return { size, light: Float64Array.from({ length: size[0] * size[1] }, (_, p) => luminance(p)) };
}
export interface Pair { bloomed: Plane; unbloomed: Plane }
export function drawWithAndWithoutBloom(bin: string, out: string, document: JsonObject, looks: { bloomed: JsonObject; unbloomed: JsonObject }, planted?: Planted): Pair {
  const doc = join(out, `${String(document['id'])}.json`);
  writeFileSync(doc, JSON.stringify(document));
  const size = document['size'] as Size;
  const call = (look: JsonObject): JsonObject => ({ call: 'view3d', doc, look, size, frames: 1, capture: 'every', targets: ['pre_tone'] });
  const [bloomed, unbloomed] = replies(bin, out, [call(looks.bloomed), call(looks.unbloomed)], planted);
  return { bloomed: preTone(out, bloomed!, size, 'the frame with bloom'), unbloomed: preTone(out, unbloomed!, size, 'the frame with bloom off') };
}
