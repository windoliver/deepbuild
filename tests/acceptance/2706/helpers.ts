import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  REPO, arr, box, hashOf, linearChannel, look, matte, obj, sessionDoc, shown, sun,
  type JsonObject, type JsonValue, type ViewFrame,
} from '../446/helpers.ts';
import { load, takeGpuLease } from '../2516/helpers.ts';

export {
  REPO, failsNaming, framesOf, hashOf, inconclusive, none, requireMetal, sha256, useDir, useGpu, writeJson,
} from '../446/helpers.ts';
export type { JsonObject, JsonValue, ViewFrame } from '../446/helpers.ts';
export { GPU_LEASE, judgeLimit, median, p95 } from '../2516/helpers.ts';

export const BASE_SHA = '2ea1a09a30f08b799b3f5d6e1959795b8d1aac0b';

export const AC = {
  1: 'AC1 #2706.a58c07d3',
  2: 'AC2 #2706.e41dc0b3',
  3: 'AC3 #2706.6dbb0fe4',
  4: 'AC4 #2706.ccfc84de',
  5: 'AC5 #2706.e3e8ecc8',
} as const;

export const PREPASS = 'scene3d.ao_prepass';
export const MARCH = 'scene3d.ao';
export const BLUR = 'scene3d.ao_blur';

export type Plant = 'ao_contact_blur' | 'ao_stale_blur' | 'ao_contact_skips_blur';

export function drive(bin: string, out: string, calls: JsonObject[], plant?: Plant): JsonObject[] {
  const args = ['run', ...(plant ? ['--planted', plant] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 3_600_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '').map((l): JsonValue => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(lines[0], `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export const CONTACT: JsonObject = { length: 0.3, samples: 16 };
export const AO_HALF: JsonObject = { radius: 0.5, strength: 1, samples: 8, resolution: 'half', multi_bounce: true, specular: true };

export interface Setting { name: string; ao: JsonObject | 'none'; passes: string[] }
export const TIMED_SETTINGS: Setting[] = [
  { name: 'ao off', ao: 'none', passes: [PREPASS, MARCH] },
  { name: 'ao on, 8 samples', ao: AO_HALF, passes: [PREPASS, MARCH, BLUR] },
];
export const RUNS = 5;
export const EVIDENCE = join(REPO, 'docs', 'evidence', '2706');

export type Run = Map<string, Map<string, number[]>>;
export type Outcome = { status: 'INCONCLUSIVE'; reason: string } | { status: 'READ'; runs: Run[]; loads: { start: number; end: number }[] };

export function underTheLease(leaseFile: string, drawRun: (k: number) => Run): Outcome {
  const lease = takeGpuLease(leaseFile);
  if (!lease.ok) return { status: 'INCONCLUSIVE', reason: lease.reason };
  try {
    drawRun(0);
    const runs: Run[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const start = load();
      runs.push(drawRun(k));
      loads.push({ start, end: load() });
      if (!lease.ours()) return { status: 'INCONCLUSIVE', reason: `the machine's GPU lease (${leaseFile}) was taken by another job during run ${k}` };
    }
    return { status: 'READ', runs, loads };
  } finally { lease.release(); }
}

export const lookWith = (ao: JsonObject | 'none'): JsonObject =>
  ({ ...look('none', -Math.log2(1.2)), id: ao === 'none' ? 'look-2706-ao-none' : `look-2706-ao-${String(ao['samples'])}-${String(ao['resolution'])}`, ao });

export const YARD_SIZE: [number, number] = [640, 400];
export const YARD_FRAMES = 10;

export function yardDoc(): JsonObject {
  return sessionDoc('yard-2706', YARD_SIZE, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.4, 0], orbit: { azimuth: 0, elevation: 22, distance: 6 }, fov: 50, near: 0.1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0.25, 0.35, 0.55, 1], low: [0.55, 0.55, 0.55, 1], ambient_top: [0.45, 0.45, 0.45], ambient_low: [0.3, 0.3, 0.3] } },
    grey: matte(0.6),
    floor: box([20, 0.1, 20], [0, -0.05, 0], { material: 'grey' }),
    crate: box([1, 1, 1], [0, 0.5, 0], { material: 'grey' }),
    post: box([0.2, 1.6, 0.2], [1.3, 0.8, 0.7], { material: 'grey' }),
    step: box([1.6, 0.15, 0.8], [-1.4, 0.075, 0.5], { material: 'grey' }),
    cube: box([0.3, 0.3, 0.3], [0.4, 0.15, 1.2], { material: 'grey' }),
    sun: sun(3, [-38, 30, 0], { shadow: true }),
  }, { light_policy: { contact: CONTACT }, channels: { turn: linearChannel('items/cam/params/orbit/azimuth', 0, 90, 1) } });
}

export const yardCall = (doc: string, ao: JsonObject | 'none', extra: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, look: lookWith(ao), size: YARD_SIZE, ...extra });

export function hashMismatches(reference: ViewFrame[], got: ViewFrame[], who: string, against: string): string[] {
  const failures: string[] = [];
  if (got.length !== reference.length) failures.push(`${who} drew ${got.length} frames and ${against} ${reference.length}`);
  for (const r of reference) {
    const g = got.find((f) => f.frame === r.frame);
    if (!g) { failures.push(`frame ${r.frame}: ${who} drew no such frame`); continue; }
    const mine = hashOf(g, who);
    const theirs = hashOf(r, against);
    if (mine !== theirs) failures.push(`frame ${r.frame}: ${who} hashes ${mine.slice(0, 16)}, ${against} ${theirs.slice(0, 16)}`);
  }
  return failures;
}

const BASE_TARGET = join(REPO, 'target', 'acceptance-2706-base');
export const withoutGitVars = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(0, 4000);

function buildBaseInto(dir: string): string {
  const tree = join(dir, 'tree');
  mkdirSync(tree);
  try {
    const archive = spawnSync('git', ['archive', '--format=tar', BASE_SHA], { cwd: REPO, env: withoutGitVars(), maxBuffer: 2 * 1024 * 1024 * 1024 });
    if (archive.status !== 0) return `git archive ${BASE_SHA} failed: ${archive.stderr?.toString().slice(0, 2000)}`;
    const untar = spawnSync('tar', ['-x', '-C', tree], { input: archive.stdout, maxBuffer: 64 * 1024 * 1024 });
    if (untar.status !== 0) return `tar -x of the base's tree failed: ${untar.stderr?.toString().slice(0, 2000)}`;
    const env = { ...withoutGitVars(), CARGO_TARGET_DIR: BASE_TARGET, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const build = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], { cwd: tree, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
    if (build.error) return `cargo could not run: ${build.error.message}`;
    if (build.status !== 0) return `the base's deep-gpu does not build from ${BASE_SHA.slice(0, 10)}:\n${quiet(build.stderr ?? '')}`;
    copyFileSync(join(BASE_TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
    return '';
  } finally { rmSync(tree, { recursive: true, force: true }); }
}

export function useBaseGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-2706-base-'));
    error = buildBaseInto(dir);
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `the merge base's deep-gpu, built from ${BASE_SHA.slice(0, 10)}'s own tree`).toBe('');
    return join(dir, 'deep-gpu');
  };
}
