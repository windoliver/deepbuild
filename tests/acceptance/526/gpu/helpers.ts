import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { arr, inconclusive, isObject, num, obj, sha256, shown, str, type JsonObject, type JsonValue } from '../../423/helpers.ts';
import { blur, look as plainLook } from '../../419/helpers.ts';
import type { Matrix, Vec3 } from '../../1988/glb.ts';

export { arr, inconclusive, isObject, num, obj, sha256, shown, str, type JsonObject, type JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..', '..');
export const AC = {
  1: 'AC1 #526.771064a2',
  11: 'AC11 #526.338d5225',
  13: 'AC13 #526.6834b9bc',
  14: 'AC14 #526.fc43c496',
  15: 'AC15 #526.f9e932b6',
} as const;
export const TIMEOUT = 7_200_000;
export const WAIT_MINUTES = '60';

export const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');

export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws on macOS's Metal device; this is ${process.platform}`);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
export function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}

const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
export function leasedBuild(args: string[], cwd: string, target: string): string {
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', ...args], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (/no grant/i.test(said) && r.status !== 0) inconclusive(`the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}`);
  return r.status === 0 ? '' : `scripts/lease cargo build --locked ${args.join(' ')} failed: ${said}`;
}

const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const PACKAGES = { 'deep-gpu': ['-p', 'deep-gpu-layer', '--bin', 'deep-gpu'], 'deep-show': ['-p', 'deep-show', '--bin', 'deep-show'] } as const;
export function useBin(name: keyof typeof PACKAGES): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), `deep-526-${name}-`));
    error = leasedBuild([...PACKAGES[name]], REPO, TARGET);
    if (error === '') copyFileSync(join(TARGET, 'debug', name), join(dir, name));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, `${name} builds`).toBe(''); return join(dir, name); };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-526-gpu-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
export function writeAsset(dir: string, bytes: Buffer): { sha: string; path: string } {
  const sha = sha256(bytes); const path = join(dir, sha);
  writeFileSync(path, bytes);
  return { sha, path };
}

export type Planted = 'preskin_per_pass' | 'preskin_previous_palette' | 'preskin_tangent_xyz_only';
export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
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

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${tilde(shown(reply))}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameAt(frames: JsonObject[], n: number, what: string): JsonObject {
  const f = frames.filter((x) => x['frame'] === n).at(-1);
  expect(f, `${what}: frame ${n} is in the reply`).toBeDefined();
  return f!;
}
export const valueOf = (frame: JsonObject, path: string, what: string): JsonValue => {
  const values = obj(frame['values'], `${what}: frame ${String(frame['frame'])}'s values`);
  expect(path in values, `${what}: frame ${String(frame['frame'])} reads ${path}`).toBe(true);
  return values[path]!;
};

export const ITEM = 'walker';
export const PLACEMENT = 'walking';
export const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Generated by the #526 acceptance suite' };
const LAYER = 'alpha-main';
export const AO: JsonObject = { radius: 0.5, strength: 1, samples: 8, resolution: 'half', multi_bounce: false, specular: false };
export const blurLook = (samples: number | null): JsonObject => ({ ...plainLook(samples === null ? {} : { motionBlur: blur('samples', samples, { adaptive: false }) }), ao: AO });

export interface DocOpts { sha: string; size: [number, number]; animation: string; items?: Record<string, JsonObject>; session?: boolean; play?: boolean }
export function walkDoc(o: DocOpts): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [2.4, 1.3, 3.4], target: [0, 0.9, 0], fov: 40, near: 0.1, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [0.25, 0.4, 0.8, 1], low: [0.8, 0.8, 0.78, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.15, 0.15, 0.15] } },
    floor_mat: { kind: 'material@1', params: { base_color: [0.4, 0.4, 0.42, 1], roughness: 0.7 } },
    floor: { kind: 'plate@1', params: { grid: [1, 1], size: [12, 12] }, at: { pos: [0, 0, 0] }, material: 'floor_mat' },
    ...(o.items ?? {}),
    [ITEM]: { kind: 'mesh.asset@1', params: { sha256: o.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { withIds[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }; });
  return {
    format: 1, ...(o.session === false ? {} : { id: `walk-526-${o.animation}` }), profile: 'scene', title: `#526 ${o.animation}`, description: `The generated character playing its ${o.animation}: a #526 acceptance fixture.`,
    size: o.size, camera: 'cam', transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } },
    assets: { [ITEM]: { sha256: o.sha, kind: 'mesh', license: LICENSE } },
    ...(o.play === false ? {} : {
      clips: { [o.animation]: { from_asset: { asset: ITEM, animation: o.animation } } },
      placements: { [PLACEMENT]: { clip: o.animation, slots: { item: ITEM }, start: '0s', repeat: { count: 10, mode: 'wrap' }, rate: 1, influence: 1, blend: 'replace' } },
    }),
    items: withIds,
  };
}

export const SUN_AND_SPOTS: Record<string, JsonObject> = {
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true, cascades: 3 }, at: { rot: [-50, 30, 0] } },
  spot_a: { kind: 'light.spot@1', params: { power: 40, color: [1, 1, 1], shadow: true, outer: 45, inner: 40 }, at: { pos: [0.4, 3.5, 0.2], rot: [-90, 0, 0] } },
  spot_b: { kind: 'light.spot@1', params: { power: 40, color: [1, 1, 1], shadow: true, outer: 45, inner: 40 }, at: { pos: [-0.4, 3.5, -0.2], rot: [-90, 0, 0] } },
};
export const passCountDoc = (sha: string, session = true): JsonObject => ({ ...walkDoc({ sha, size: [480, 360], animation: 'walk', items: SUN_AND_SPOTS, session }), light_policy: { shadowed: { spots: 2 } } });

export interface Skinned { node: string; primitive: number; positions: Vec3[]; normals: Vec3[]; tangents: [number, number, number, number][] | null }
export function skinnedOf(v: JsonValue | undefined, what: string): Skinned[] {
  return arr(v, what).map((e, i) => {
    const o = obj(e, `${what}[${i}]`);
    const rows = (x: JsonValue | undefined, w: number, k: string): number[][] => arr(x, `${what}[${i}].${k}`).map((r, j) => {
      const a = arr(r, `${what}[${i}].${k}[${j}]`);
      expect(a.length, `${what}[${i}].${k}[${j}] has ${w} numbers`).toBe(w);
      return a.map((n, c) => num(n, `${what}[${i}].${k}[${j}][${c}]`));
    });
    return {
      node: str(o['node'], `${what}[${i}].node`), primitive: num(o['primitive'], `${what}[${i}].primitive`),
      positions: rows(o['positions'], 3, 'positions') as Vec3[], normals: rows(o['normals'], 3, 'normals') as Vec3[],
      tangents: o['tangents'] === null || o['tangents'] === undefined ? null : rows(o['tangents'], 4, 'tangents') as [number, number, number, number][],
    };
  });
}

export function vertexGaps(got: number[][], want: number[][], tol: number, what: string, cap = 8): string[] {
  if (got.length !== want.length) return [`${what}: ${got.length} vertices, ${want.length} wanted`];
  const out: string[] = [];
  for (let v = 0; v < got.length && out.length < cap; v++) {
    const d = Math.max(...want[v]!.map((x, c) => Math.abs((got[v]![c] ?? NaN) - x)));
    if (!(d <= tol)) out.push(`${what}: vertex ${v} is ${JSON.stringify(got[v])}, ${JSON.stringify(want[v]!.map((x) => +x.toFixed(7)))} wanted (off by ${d})`);
  }
  return out;
}

export function matrixGap(got: JsonValue | undefined, want: Matrix): number {
  if (!Array.isArray(got) || got.length !== 16 || got.some((x) => typeof x !== 'number')) return Infinity;
  return Math.max(...want.map((x, k) => Math.abs((got[k] as number) - x)));
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => f.includes(n)), `${what}: a failure names ${n}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
function git(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: gitEnv() });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
function archive(commit: string, into: string): Promise<string> {
  return new Promise((done) => {
    const from = spawn('git', ['archive', '--format=tar', commit], { cwd: REPO, env: gitEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    const to = spawn('tar', ['-x', '-C', into], { stdio: ['pipe', 'ignore', 'pipe'] });
    let errors = ''; const codes: (number | null)[] = [];
    const ended = (code: number | null): void => { codes.push(code); if (codes.length === 2) done(codes.every((c) => c === 0) ? '' : `git archive ${commit} | tar -x exited ${codes.join(' and ')}: ${errors.slice(0, 2000)}`); };
    from.stderr.on('data', (d: Buffer) => { errors += d.toString(); });
    to.stderr.on('data', (d: Buffer) => { errors += d.toString(); });
    from.on('close', ended); to.on('close', ended);
    from.stdout.pipe(to.stdin);
  });
}
export interface MergeBase { commit: string; bin: string }
export async function mergeBaseGpu(): Promise<MergeBase> {
  const r = git(['merge-base', 'HEAD', 'origin/main']);
  const commit = r.stdout.trim();
  expect(r.status === 0 && /^[0-9a-f]{40}$/.test(commit), `this checkout has a merge base with origin/main: ${r.stderr.trim()}`).toBe(true);
  const root = join(REPO, 'target', 'acceptance-526-gpu-main');
  const tree = join(root, `${commit}-tree`);
  if (!existsSync(join(tree, 'Cargo.lock'))) {
    const partial = `${tree}.partial`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    expect(await archive(commit, partial), `the merge base's tree at ${commit.slice(0, 8)} is written from git archive`).toBe('');
    renameSync(partial, tree);
  }
  const target = join(root, commit);
  expect(leasedBuild([...PACKAGES['deep-gpu']], tree, target), `the merge base's deep-gpu builds from ${commit.slice(0, 8)}`).toBe('');
  return { commit, bin: join(target, 'debug', 'deep-gpu') };
}
