import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC5 = 'AC5 #149.75d75ba2';

const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';

export function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these frames on macOS's Metal device; this is ${process.platform}`);
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 40).join('\n  ')}`).toEqual([]);
}

const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu'];
const targetDir = (): string => resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');

function cargoBuild(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', CARGO_ARGS, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  if (run.status !== 0) return `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000)}`;
  return '';
}

export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-149-ac5c-bin-'));
    error = cargoBuild();
    if (error === '') copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `deep-gpu builds: cargo ${CARGO_ARGS.join(' ')}`).toBe(''); return join(dir, 'deep-gpu'); };
}

export function useOut(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-149-ac5c-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const label = 'deep-gpu run';
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 2_400_000, killSignal: 'SIGKILL' });
  if (run.error && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') expect.fail(`${label} did not finish within 2,400 s`);
  if (run.error) throw Error(`${label}: ${run.error.message}`);
  expect(run.status, `${label} exits 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${label}: one output line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonObject;
  expect(answer['ok'], `${label} accepted the scenario: ${shown(answer)}`).toBe(true);
  const replies = answer['replies'] as JsonObject[];
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return replies;
}

export function hashesOf(reply: JsonObject, what: string): Map<number, string> {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} is drawn, not refused: ${shown(reply)}`).toBeUndefined();
  const frames = reply['frames'];
  expect(Array.isArray(frames), `${what}: its reply lists frames: ${shown(reply)}`).toBe(true);
  const hashes = new Map<number, string>();
  for (const f of frames as JsonObject[]) {
    const hash = f['pixel_hash'];
    expect(typeof hash === 'string' && hash.length > 0, `${what}: frame ${shown(f['frame'])} has a pixel hash: ${shown(f)}`).toBe(true);
    hashes.set(f['frame'] as number, hash as string);
  }
  return hashes;
}

export const film2d = (doc: JsonObject, look: JsonObject, fps: number, from: number, frames: number): JsonObject =>
  ({ call: 'film2d', doc, look, fps, from, frames, hash: true });

export const view3d = (doc: string, look: JsonObject, size: [number, number], fps: number, from: number, frames: number): JsonObject =>
  ({ call: 'view3d', doc, look, size, fps, from, frames });

export interface Runs { played: Map<number, string>; seeks: Map<number, Map<number, string>>; still: Map<number, string>; plain: string }

export function judgeFamily(family: string, runs: Runs, played: number, stillFrames: number): string[] {
  const failures: string[] = [];
  for (let n = 0; n < played; n++) if (!runs.played.has(n)) failures.push(`${family}: the played film has no frame ${n}`);
  if (runs.played.get(0) === runs.played.get(played - 1)) failures.push(`${family}: the played film's frames 0 and ${played - 1} are the same picture, so it doesn't move and seeking proves nothing`);
  for (const [from, seek] of runs.seeks) {
    for (let n = from; n < played; n++) {
      const got = seek.get(n);
      const want = runs.played.get(n);
      if (got === undefined) failures.push(`${family}: the seek to frame ${from} has no frame ${n}`);
      else if (got !== want) failures.push(`${family}: frame ${n} reached by seeking to frame ${from} has pixel hash ${got}, the played frame ${n} has ${want}`);
    }
  }
  const first = runs.still.get(0);
  for (let n = 1; n < stillFrames; n++) {
    const got = runs.still.get(n);
    if (got !== first) failures.push(`${family}: with nothing moving, frame ${n} has pixel hash ${got} and frame 0 ${first}: a field reseeds with playback`);
  }
  if (first === runs.plain) failures.push(`${family}: the still frame with the family's fields equals the one without them (${first}), so its fields don't draw here and seeking proves nothing for them`);
  return failures;
}
