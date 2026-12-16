import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync, writeSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const CRITERION = '#1992.9d39bde2';
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const HD: [number, number] = [1920, 1080];
export const FRAMES = 40;
export const KEPT = 30;
export const ROUNDS = 5;
export const WITHIN = 0.02;
export const LINEAR: JsonObject = { linear: { near: 30, far: 600 } };
export const GPU_LEASE = join(process.env['HOME'] ?? homedir(), '.cache', 'deepbuild-gpu', 'lease');

export interface Verdict { status: string; reason?: string }
export interface Bench {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: JsonObject; loads: { start: number; end: number }[]; idle: (number | null)[] }) => Verdict;
  references: { model: string }[];
}

export const bench = (): Promise<Bench> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Bench>;

export const tilde = (text: string): string => text.split(homedir()).join('~');

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export async function offReference(): Promise<string | null> {
  if (process.platform !== 'darwin') return `the cost is read on a reference Mac's Metal GPU; this is ${process.platform}`;
  const model = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).stdout?.trim() ?? '';
  const models = (await bench()).references.map((r) => r.model);
  return models.includes(model) ? null : `this machine is ${model || 'unknown'}, none of the reference Macs (${models.join(', ')})`;
}

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const said = (text: string): string => tilde(text.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n')).slice(0, 4000);

function git(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', env: gitEnv(), maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, stdout: (r.stdout ?? '').trim(), stderr: r.stderr ?? '' };
}

function cargoGpu(cwd: string, target: string): string {
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-gpu'], {
    cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...gitEnv(), CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  return run.status === 0 ? '' : `cargo build --locked --bin deep-gpu in ${tilde(cwd)} exited ${String(run.status)}:\n${said(run.stderr ?? '')}`;
}

export interface Sides { change: string; base: string; baseCommit: string }

function writeBaseTree(commit: string, tree: string): string {
  if (existsSync(join(tree, 'Cargo.lock'))) return '';
  const partial = `${tree}.partial`;
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  const tar = spawnSync('git', ['archive', '--format=tar', commit], { cwd: REPO, env: gitEnv(), maxBuffer: 4 * 1024 * 1024 * 1024 });
  if (tar.status !== 0) return `git archive ${commit} exited ${String(tar.status)}: ${String(tar.stderr ?? '').slice(0, 2000)}`;
  const untar = spawnSync('tar', ['-x', '-C', partial], { input: tar.stdout, maxBuffer: 64 * 1024 * 1024 });
  if (untar.status !== 0) return `tar -x of the merge base's tree exited ${String(untar.status)}: ${String(untar.stderr ?? '').slice(0, 2000)}`;
  renameSync(partial, tree);
  return '';
}

export function useSides(): () => Sides {
  let dir = '';
  let error = '';
  let sides: Sides = { change: '', base: '', baseCommit: '' };
  beforeAll(async () => {
    if (await offReference()) return;
    const head = git(['rev-parse', 'HEAD']);
    const base = git(['merge-base', 'HEAD', 'origin/main']);
    if (base.status !== 0 || !/^[0-9a-f]{40}$/.test(base.stdout)) { error = `this checkout has no merge base with origin/main: ${base.stderr.trim().split('\n')[0] ?? ''}`; return; }
    dir = mkdtempSync(join(tmpdir(), 'deep-1992-4688-b-'));
    const changeTarget = process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
    error = cargoGpu(REPO, changeTarget);
    if (error) return;
    copyFileSync(join(changeTarget, 'debug', 'deep-gpu'), join(dir, 'deep-gpu-change'));
    sides = { change: join(dir, 'deep-gpu-change'), base: join(dir, 'deep-gpu-change'), baseCommit: base.stdout };
    if (base.stdout === head.stdout) return;
    const root = join(REPO, 'target', 'acceptance-1992-redraft-4688-b');
    const tree = join(root, `${base.stdout}-tree`);
    error = writeBaseTree(base.stdout, tree) || cargoGpu(tree, join(root, base.stdout));
    if (error) return;
    copyFileSync(join(root, base.stdout, 'debug', 'deep-gpu'), join(dir, 'deep-gpu-base'));
    sides = { ...sides, base: join(dir, 'deep-gpu-base') };
  }, 5_400_000); // deadline: a debug build of deep-gpu for the change and one from the merge base's own tree
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'deep-gpu builds for the change and for the merge base').toBe('');
    return sides;
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1992-4688-b-out-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function castleWith(out: string, curve: JsonValue): string {
  const castle = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.json'), 'utf8')) as JsonObject;
  const items = castle['items'] as Record<string, JsonObject>;
  const sky = Object.values(items).find((i) => i['kind'] === 'sky@1');
  expect(sky, 'the castle fixture has its sky').toBeDefined();
  const params = sky!['params'] as JsonObject;
  expect(params['fog_curve'], 'the castle fixture fogs by the exp curve as it ships').toBe('exp');
  params['fog_curve'] = curve;
  const name = isObject(curve) ? 'castle-linear.json' : `castle-${String(curve)}.json`;
  const file = join(out, name);
  writeFileSync(file, JSON.stringify(castle));
  return file;
}

export function castleFrameP50(bin: string, out: string, doc: string, what: string): number {
  const look = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as JsonObject;
  const call: JsonObject = { call: 'view3d', doc, look, size: HD, packs: [join(REPO, 'packs', 'composites-1.0.0')], frames: FRAMES, fps: 30, timings: true, capture: [] };
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' }); // deadline: one process drawing the castle's 40 frames at 1080p
  expect(run.error, `${what}: deep-gpu run finished: ${String(run.error?.message)}`).toBeUndefined();
  expect(run.status, `${what}: deep-gpu run exited 0; stderr: ${tilde(run.stderr ?? '').slice(-2000)}`).toBe(0);
  const line = (run.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '';
  const answer = JSON.parse(line) as JsonObject;
  expect(answer['ok'], `${what}: deep-gpu took the call: ${line.slice(0, 1500)}`).toBe(true);
  const reply = (answer['replies'] as JsonValue[] | undefined)?.[0];
  expect(isObject(reply) && reply['code'] === undefined, `${what}: the castle is drawn, not refused: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  const frames = (reply as JsonObject)['frames'];
  expect(Array.isArray(frames) && frames.length === FRAMES, `${what}: every one of the ${FRAMES} frames is reported`).toBe(true);
  const ms = (frames as JsonValue[]).slice(FRAMES - KEPT).map((f, k) => {
    const v = isObject(f) ? f['gpu_ms'] : undefined;
    expect(typeof v === 'number' && Number.isFinite(v) && v > 0, `${what}, frame ${FRAMES - KEPT + k}: gpu_ms is the frame's time on the GPU (got ${JSON.stringify(v)})`).toBe(true);
    return v as number;
  });
  return median(ms);
}

export interface Lease { ok: boolean; reason: string; ours: () => boolean; release: () => void }

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
};

export function takeGpuLease(file = GPU_LEASE): Lease {
  mkdirSync(dirname(file), { recursive: true });
  const ours = (): boolean => { try { return readFileSync(file, 'utf8').trim() === String(process.pid); } catch { return false; } };
  for (let tries = 0; tries < 3; tries++) {
    try {
      const fd = openSync(file, 'wx');
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return { ok: true, reason: '', ours, release: () => { if (ours()) unlinkSync(file); } };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      let holder = NaN;
      try { holder = Number(readFileSync(file, 'utf8').trim()); } catch { holder = NaN; }
      if (Number.isInteger(holder) && holder > 0 && alive(holder)) return { ok: false, reason: `another GPU job holds the machine's GPU lease (${tilde(file)}, process ${holder})`, ours, release: () => undefined };
      try { unlinkSync(file); } catch { holder = NaN; }
    }
  }
  return { ok: false, reason: `the machine's GPU lease (${tilde(file)}) could not be taken`, ours, release: () => undefined };
}
