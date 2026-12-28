import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { LOOK, WRITER, arr, isObject, obj, writeDoc, type JsonObject, type JsonValue } from '../1903/helpers.ts';

export type { JsonObject, JsonValue };
export { arr, isObject, obj, writeDoc };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const NODE = process.execPath;
const BIN = 'deep-gpu';

export const FULL_SCREEN: [number, number] = [3456, 2234];
export const SMALL: [number, number] = [1280, 800];
export const LESS_BYTES = 150_000_000;
export const WITHIN = 0.1;
export const SCENE = 'scene';
export const MIRROR_PASS = 'scene3d.mirror';
export const FLARE_PASS = 'scene3d.flare';
export const SKIPS_CASCADES = 'skips_cascades_prepare';

export const within = (value: number, of: number): boolean => Math.abs(value - of) <= WITHIN * of;

export const everyPassScene = (): JsonObject => JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '2189', 'fixtures', 'every-pass.json'), 'utf8')) as JsonObject;

export function envelopeCall(dir: string, pixels: [number, number]): JsonObject {
  return {
    call: 'envelope', look: LOOK, writer: WRITER, store: join(dir, 'store'), scene: writeDoc(dir, 'every-pass', everyPassScene()),
    render: { seconds: 1, pixels }, first_frame_wait: false,
  };
}

export function countsCall(dir: string, pixels: [number, number]): JsonObject {
  return { call: 'envelope_counts', look: LOOK, writer: WRITER, doc: writeDoc(dir, 'every-pass', everyPassScene()), render: { seconds: 1, pixels } };
}

function git(...args: string[]): { status: number | null; out: string; err: string } {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', timeout: 30_000 });
  return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() };
}

export function mergeBase(): string {
  const head = git('rev-parse', 'HEAD');
  expect(head.status, `BLOCKED: ${REPO} is a git checkout: ${head.err}`).toBe(0);
  const base = git('merge-base', 'HEAD', 'origin/main');
  expect(base.status, `BLOCKED: git merge-base HEAD origin/main: ${base.err}`).toBe(0);
  if (base.out !== head.out) return base.out;
  const parent = git('rev-parse', 'HEAD^1');
  expect(parent.status, `BLOCKED: HEAD is origin/main and has no first parent: ${parent.err}`).toBe(0);
  return parent.out;
}

export function changedSince(sha: string, path: string): string {
  return git('diff', '--name-only', sha, '--', path).out;
}

export interface Build { release: boolean; features?: string }
export type Side = 'head' | 'base';

function buildArgs(b: Build): string[] {
  return ['build', '--locked', ...(b.release ? ['--release'] : []), '--bin', BIN, ...(b.features ? ['--features', b.features] : [])];
}

function cargo(src: string, target: string, b: Build): string {
  const r = spawnSync(NODE, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', ...buildArgs(b)], {
    cwd: src, env: { ...process.env, CARGO_TARGET_DIR: target }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000,
  });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${buildArgs(b).join(' ')} in ${src} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useSides(b: Build, sides: readonly Side[], when: () => boolean = () => true): (side: Side) => string {
  const dir = { path: '' };
  const errors = new Map<Side, string>();
  beforeAll(() => {
    if (!when()) return;
    dir.path = mkdtempSync(join(tmpdir(), 'deep-2692-bin-'));
    for (const side of sides) {
      const bin = join(dir.path, `${BIN}-${side}`);
      let src = REPO;
      let target = process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
      if (side === 'base') {
        const sha = mergeBase();
        src = join(dir.path, 'base-src');
        target = join(dir.path, 'base-target');
        mkdirSync(src);
        const tar = spawnSync('bash', ['-c', 'set -o pipefail; git -C "$1" archive --format=tar "$2" | tar -x -C "$3"', 'bash', REPO, sha, src], { encoding: 'utf8', timeout: 300_000 });
        if (tar.status !== 0) { errors.set(side, `BLOCKED: exporting the merge base ${sha} failed: ${tar.stderr.slice(-1500)}`); continue; }
      }
      const error = cargo(src, target, b);
      const built = join(target, b.release ? 'release' : 'debug', BIN);
      if (error === '' && existsSync(built)) copyFileSync(built, bin);
      errors.set(side, error === '' && !existsSync(built) ? `cargo left no ${built}` : error);
    }
  }, 7_200_000);
  afterAll(() => { if (dir.path) rmSync(dir.path, { recursive: true, force: true }); dir.path = ''; });
  return (side) => {
    expect(errors.get(side) ?? `the ${side} binary was not built`, `the ${side} binary builds: cargo ${buildArgs(b).join(' ')}`).toBe('');
    return join(dir.path, `${BIN}-${side}`);
  };
}

export function useOut(): () => string {
  const dir = { path: '' };
  beforeEach(() => { dir.path = mkdtempSync(join(tmpdir(), 'deep-2692-')); });
  afterEach(() => { if (dir.path) rmSync(dir.path, { recursive: true, force: true }); dir.path = ''; });
  return () => dir.path;
}

export const onMac = (): boolean => process.platform === 'darwin';
export const notOnMetal = (): string => `INCONCLUSIVE (not measured: the criterion is on Metal, and this is ${process.platform})`;

export interface RunOptions { backend?: 'noop'; planted?: string }

export type Ran = { skip: string } | { replies: JsonObject[] };

export function runCalls(bin: string, out: string, calls: JsonObject[], o: RunOptions = {}): Ran {
  const args = ['run', ...(o.backend ? ['--backend', o.backend] : []), ...(o.planted ? ['--planted', o.planted] : [])];
  const shown = `${bin} ${args.join(' ')}`;
  const s = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 2_400_000, killSignal: 'SIGKILL' });
  const timedOut = s.error !== undefined && (s.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  expect(timedOut, `${shown} finished within its timeout`).toBe(false);
  if (s.error) throw Error(`${shown}: ${s.error.message}`);
  const lines = (s.stdout ?? '').split('\n').filter((l) => l !== '');
  let first: JsonValue = null;
  try { first = JSON.parse(lines[0] ?? 'null') as JsonValue; } catch { first = lines[0] ?? null; }
  if (s.status === 1 && isObject(first) && first['code'] === 'no_device') return { skip: `INCONCLUSIVE (not measured: no Metal device: ${JSON.stringify(first['reason'])})` };
  expect(s.status, `${shown} exited 0; stdout: ${(s.stdout ?? '').slice(0, 1500)}; stderr: ${(s.stderr ?? '').slice(-3000)}`).toBe(0);
  const a = obj(first, `${shown}: the answer`);
  expect(a['ok'], `${shown} accepted the scenario: ${JSON.stringify(a).slice(0, 2000)}`).toBe(true);
  const replies = arr(a['replies'], `${shown}: replies`).map((r, i) => obj(r, `${shown}: replies[${i}]`));
  expect(replies.length, `${shown}: one reply per call`).toBe(calls.length);
  const lost = replies.find((r) => r['code'] === 'no_device' || r['code'] === 'unsupported_platform');
  if (lost !== undefined) return { skip: `INCONCLUSIVE (not measured: the device could not be had: ${JSON.stringify(lost).slice(0, 600)})` };
  return { replies };
}

export function sceneRow(reply: JsonObject, what: string): JsonObject {
  expect(reply['code'], `${what} is answered, not refused: ${JSON.stringify(reply).slice(0, 3000)}`).toBeUndefined();
  const row = arr(reply['fixtures'], `${what}: fixtures`).map((f, i) => obj(f, `${what}: fixtures[${i}]`)).find((f) => f['fixture'] === SCENE);
  expect(row, `${what} has a scene row`).toBeDefined();
  expect(row!['why'], `${what}: the scene row was played`).not.toBe('not_run');
  return row!;
}

export function bytesIn(row: JsonObject, key: 'peak_bytes' | 'estimate_bytes', what: string): number {
  const gm = obj(row['gpu_memory'], `${what}: gpu_memory`);
  const v = gm[key];
  expect(typeof v === 'number' && Number.isFinite(v) && v > 0, `${what}: gpu_memory.${key} is a reading above 0, got ${JSON.stringify(v)}`).toBe(true);
  return v as number;
}

export function mirrorRenderers(row: JsonObject, what: string): number {
  const v = row['mirror_renderers'];
  expect(typeof v === 'number' && Number.isInteger(v) && v >= 0, `${what}: mirror_renderers is a count, got ${JSON.stringify(v)}`).toBe(true);
  return v as number;
}

export const mb = (bytes: number): string => `${bytes} B (${(bytes / 1e6).toFixed(1)} MB)`;
