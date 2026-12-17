import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { LOOK, WRITER, arr, isObject, obj, writeDoc, type JsonObject, type JsonValue } from '../1903/helpers.ts';

export type { JsonObject, JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const NODE = process.execPath;
const BIN = 'deep-gpu';

export const FULL_SCREEN: [number, number] = [3456, 2234];
export const SIZE_THE_CHECK_ADMITS: [number, number] = [2560, 1600];
export const LESS_BYTES = 150_000_000;
export const SESSION = 'every-pass';
export const SCENE = 'scene';
export const FRAMES = 60;

export function everyPassSizedForTheCheck(): JsonObject {
  const doc = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '2189', 'fixtures', 'every-pass.json'), 'utf8')) as JsonObject;
  return { ...doc, size: SIZE_THE_CHECK_ADMITS };
}

export function liveCall(dir: string): JsonObject {
  return {
    call: 'live', look: LOOK, frames: FRAMES, report: ['memory'],
    sessions: [{ session: SESSION, writer: WRITER, doc: writeDoc(dir, 'every-pass-live', everyPassSizedForTheCheck()), size: FULL_SCREEN }],
  };
}

export function envelopeCall(dir: string): JsonObject {
  return {
    call: 'envelope', look: LOOK, writer: WRITER, store: join(dir, 'store'), scene: writeDoc(dir, 'every-pass-envelope', everyPassSizedForTheCheck()),
    render: { seconds: 1, pixels: FULL_SCREEN }, first_frame_wait: false,
  };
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

export type Side = 'head' | 'base';
const BUILD_ARGS = ['build', '--locked', '--release', '--bin', BIN];

function cargo(src: string, target: string): string {
  const r = spawnSync(NODE, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', ...BUILD_ARGS], {
    cwd: src, env: { ...process.env, CARGO_TARGET_DIR: target }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000,
  });
  if (r.error) return `cargo could not run: ${r.error.message}`;
  if (r.status !== 0) return `cargo ${BUILD_ARGS.join(' ')} in ${src} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-4000)}`;
  return '';
}

export function useReleaseSides(when: () => boolean): (side: Side) => string {
  const dir = { path: '' };
  const errors = new Map<Side, string>();
  beforeAll(() => {
    if (!when()) return;
    dir.path = mkdtempSync(join(tmpdir(), 'deep-2692-ac1-bin-'));
    for (const side of ['head', 'base'] as const) {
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
      const error = cargo(src, target);
      const built = join(target, 'release', BIN);
      if (error === '' && existsSync(built)) copyFileSync(built, bin);
      errors.set(side, error === '' && !existsSync(built) ? `cargo left no ${built}` : error);
    }
  }, 7_200_000);
  afterAll(() => { if (dir.path) rmSync(dir.path, { recursive: true, force: true }); dir.path = ''; });
  return (side) => {
    expect(errors.get(side) ?? `the ${side} binary was not built`, `the ${side} binary builds: cargo ${BUILD_ARGS.join(' ')}`).toBe('');
    return join(dir.path, `${BIN}-${side}`);
  };
}

export function useOut(): () => string {
  const dir = { path: '' };
  beforeEach(() => { dir.path = mkdtempSync(join(tmpdir(), 'deep-2692-ac1-')); });
  afterEach(() => { if (dir.path) rmSync(dir.path, { recursive: true, force: true }); dir.path = ''; });
  return () => dir.path;
}

export const onMac = (): boolean => process.platform === 'darwin';
export const notOnMetal = (): string => `INCONCLUSIVE (not measured: the criterion is on Metal, and this is ${process.platform})`;

export type Ran = { skip: string } | { replies: JsonObject[] };

export function runOnMetal(bin: string, out: string, calls: JsonObject[]): Ran {
  const shown = `${bin} run`;
  const s = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 2_400_000, killSignal: 'SIGKILL' });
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

export function liveViewPeakBytes(reply: JsonObject, what: string): number {
  expect(reply['code'], `${what} is answered, not refused: ${JSON.stringify(reply).slice(0, 3000)}`).toBeUndefined();
  const session = arr(reply['sessions'], `${what}: sessions`).map((s, i) => obj(s, `${what}: sessions[${i}]`)).find((s) => s['session'] === SESSION);
  expect(session?.['state'], `${what}: the session is live, not refused: ${JSON.stringify(session?.['issues'] ?? session ?? null).slice(0, 3000)}`).toBe('live');
  const before = reply['device_before'];
  expect(typeof before === 'number' && Number.isFinite(before), `${what}: the device's allocated size before the view opened is a reading, got ${JSON.stringify(before)}`).toBe(true);
  const frames = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
  expect(frames.length, `${what}: ${FRAMES} frames`).toBe(FRAMES);
  const held: number[] = [];
  for (const f of frames) {
    const view = arr(f['views'], `${what}: frame ${String(f['frame'])} views`).map((v, j) => obj(v, `${what}: frame ${String(f['frame'])} views[${j}]`)).find((v) => v['session'] === SESSION);
    expect(view?.['drawn'], `${what}: frame ${String(f['frame'])} draws the view`).toBe(true);
    const bytes = f['device_bytes'];
    expect(typeof bytes === 'number' && Number.isFinite(bytes), `${what}: frame ${String(f['frame'])}'s device_bytes is a reading, got ${JSON.stringify(bytes)}`).toBe(true);
    held.push((bytes as number) - (before as number));
  }
  const peak = Math.max(...held);
  expect(peak, `${what}: the device holds the view, ${peak} B over what it held before the view opened`).toBeGreaterThan(0);
  return peak;
}

export function mirrorRenderersOfScene(reply: JsonObject, what: string): number {
  expect(reply['code'], `${what} is answered, not refused: ${JSON.stringify(reply).slice(0, 3000)}`).toBeUndefined();
  const row = arr(reply['fixtures'], `${what}: fixtures`).map((f, i) => obj(f, `${what}: fixtures[${i}]`)).find((f) => f['fixture'] === SCENE);
  expect(row, `${what} has a scene row`).toBeDefined();
  expect(row!['why'], `${what}: the scene row was played`).not.toBe('not_run');
  const v = row!['mirror_renderers'];
  expect(typeof v === 'number' && Number.isInteger(v) && v >= 0, `${what}: mirror_renderers is a count, got ${JSON.stringify(v)}`).toBe(true);
  return v as number;
}

export const mb = (bytes: number): string => `${bytes} B (${(bytes / 1e6).toFixed(1)} MB)`;
