import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { arr, inconclusive, isObject, num, obj, sha256, shown, str, type JsonObject, type JsonValue } from '../423/helpers.ts';
import { decodePng, look as sampledLook, type Image } from '../419/helpers.ts';
import type { V3 } from './reference.ts';

export { arr, inconclusive, isObject, num, obj, sha256, shown, str, type Image, type JsonObject, type JsonValue, type V3 };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #475.67d6b2d6',
  2: 'AC2 #475.e2ed9af3',
  3: 'AC3 #475.b9e6afc0',
  4: 'AC4 #475.8cff958c',
  5: 'AC5 #475.bfe08e53',
  6: 'AC6 #475.2688fb04',
  7: 'AC7 #475.732f1610',
  8: 'AC8 #475.255d1869',
  9: 'AC9 #475.c12b387e',
  10: 'AC10 #475.c02a16aa',
  11: 'AC11 #475.796c19c5',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`rays and today's light draw on macOS's Metal device; this is ${process.platform}`);
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 60).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => f.includes(n)), `${what}: a failure names ${n}; the failures were:\n  ${failures.slice(0, 60).join('\n  ')}`).toBe(true);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
const quiet = (text: string): string => text.split('\n').filter((l) => !/Blocking waiting|Compiling|Downloaded|Downloading/.test(l)).join('\n');
const GPU_BUILD = ['-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
function leasedBuild(cwd: string, target: string): string {
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', ...GPU_BUILD], { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: target }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (/no grant/i.test(said) && r.status !== 0) inconclusive(`the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}`);
  return r.status === 0 ? '' : `scripts/lease cargo build --locked ${GPU_BUILD.join(' ')} failed: ${said}`;
}
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-475-bin-'));
    error = leasedBuild(REPO, TARGET);
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, 'deep-gpu builds with the test seam').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-475-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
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
export async function mergeBaseGpu(): Promise<{ commit: string; bin: string }> {
  const r = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  const commit = (r.stdout ?? '').trim();
  expect(r.status === 0 && /^[0-9a-f]{40}$/.test(commit), `this checkout has a merge base with origin/main: ${r.stderr}`).toBe(true);
  const root = join(REPO, 'target', 'acceptance-475-main');
  const tree = join(root, `${commit}-tree`);
  if (!existsSync(join(tree, 'Cargo.lock'))) {
    const partial = `${tree}.partial`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    expect(await archive(commit, partial), `the merge base's tree at ${commit.slice(0, 10)} is written from git archive`).toBe('');
    renameSync(partial, tree);
  }
  const target = join(root, commit);
  expect(leasedBuild(tree, target), `the merge base's deep-gpu builds from ${commit.slice(0, 10)}`).toBe('');
  return { commit, bin: join(target, 'debug', 'deep-gpu') };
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

export type Planted =
  | 'shadow_rays_to_centre' | 'ao_rays_unbounded' | 'seed_from_frames_drawn' | 'refit_rest_pose' | 'snapshot_key_omits_light'
  | 'refit_skins_itself' | 'candidate_ignores_discard' | 'auto_by_name' | 'auto_unnamed_as_hardware' | 'candidate_applied_twice'
  | 'keeps_zero_scale_instance';
type Verdict = 'yes' | 'no';
export interface Verdicts { hardware: Verdict; emulated: Verdict }
const HARDWARE_YES: Verdicts = { hardware: 'yes', emulated: 'no' };
export interface TestAdapter { name: string; type: string; vendor: number; device: number; driver: string; memory: number; features: string[]; ray_class?: string }
interface RunOptions { planted?: Planted; verdicts?: Verdicts | null; adapters?: TestAdapter[] }

export function runGpu(bin: string, out: string, calls: JsonObject[], o: RunOptions = {}): JsonObject[] {
  const verdicts = o.verdicts === undefined ? HARDWARE_YES : o.verdicts;
  const args = [
    'run',
    ...(verdicts ? ['--ray-verdicts', writeJson(out, `verdicts-${verdicts.hardware}-${verdicts.emulated}`, { ...verdicts })] : []),
    ...(o.adapters ? ['--adapters', writeJson(out, `adapters-${sha256(JSON.stringify(o.adapters)).slice(0, 12)}`, { adapters: o.adapters as unknown as JsonValue })] : []),
    ...(o.planted ? ['--planted', o.planted] : []),
  ];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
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

export function runWithRays(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const [adapter, ...rest] = runGpu(bin, out, [{ call: 'adapter' }, ...calls], planted ? { planted } : {});
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}, ray class ${shown(adapter!['ray_class'])}), so rays can't be drawn here`);
  return rest;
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
function lightOf(reply: JsonObject, what: string): string {
  framesOf(reply, what);
  const receipt = obj(reply['receipt'], `${what}: the receipt`);
  return str(receipt['light'], `${what}: receipt.light`);
}
export function expectLight(reply: JsonObject, light: 'rays' | 'without_history', what: string): void {
  expect(lightOf(reply, what), `${what}: the receipt names the light that drew it`).toBe(light);
}

function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export interface Plane { width: number; height: number; at: (x: number, y: number) => number }
export function linearRed(out: string, frame: JsonObject, size: [number, number], what: string): Plane {
  const file = readNamed(out, frame['linear'], 'f32', `${what}: the linear target`);
  expect(file.length, `${what}: the linear target holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  return { width: size[0], height: size[1], at: (x, y) => file.readFloatLE((y * size[0] + x) * 16) };
}
export function aoPlane(out: string, frame: JsonObject, size: [number, number], what: string): Plane {
  const file = readNamed(out, frame['ao'], 'f32', `${what}: the ao target`);
  expect(file.length, `${what}: the ao target holds ${size[0]} × ${size[1]} f32 values`).toBe(size[0] * size[1] * 4);
  return { width: size[0], height: size[1], at: (x, y) => file.readFloatLE((y * size[0] + x) * 4) };
}
export function finalImage(out: string, frame: JsonObject, what: string): { png: Buffer; image: Image } {
  const png = readNamed(out, frame['final'], 'png', `${what}: the final target`);
  return { png, image: decodePng(png) };
}
export function idsOf(out: string, frame: JsonObject, what: string): (x: number, y: number) => string | null {
  const image = decodePng(readNamed(out, frame['ids'], 'png', `${what}: the ids target`));
  const picks = obj(frame['picks'], `${what}: picks`);
  return (x, y) => {
    const o = (y * image.width + x) * 4;
    const pick = (image.rgba[o]! + image.rgba[o + 1]! * 256 + image.rgba[o + 2]! * 65_536 + image.rgba[o + 3]! * 16_777_216) >>> 0;
    if (pick === 0) return null;
    const id = picks[String(pick)];
    return typeof id === 'string' ? id : `unknown:${pick}`;
  };
}
export function patchMean(plane: Plane, cx: number, cy: number, r: number): number {
  let sum = 0; let n = 0;
  for (let y = Math.round(cy) - r; y <= Math.round(cy) + r; y++) for (let x = Math.round(cx) - r; x <= Math.round(cx) + r; x++) { sum += plane.at(x, y); n++; }
  return sum / n;
}
export const fmt = (x: number): string => String(Number(x.toFixed(4)));

const AO_LOOK: JsonObject = { radius: 0.5, strength: 1, samples: 8, resolution: 'half', multi_bounce: false, specular: false };
export interface LookOptions { exportSamples?: number; ao?: boolean; history?: boolean }
export function look(o: LookOptions = {}): JsonObject {
  return {
    ...sampledLook({ live: 1, export: o.exportSamples ?? 1 }),
    ...(o.ao ? { ao: AO_LOOK } : {}),
    ...(o.history ? { history: { mode: 'antialias', window: 8 } } : {}),
  };
}

const AGENT = 'agent:sess-alpha';
export function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #475 acceptance fixture.`, size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } }, ...extra, items: withIds,
  };
}
export const box = (size: V3, pos: V3, extra: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...extra });
export const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
export const matte = (rho: number, extra: JsonObject = {}): JsonObject => material({ base_color: [rho, rho, rho, 1], roughness: 1, specular_level: 0, ...extra });
export const orthoDown = (target: V3, width: number, height: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [target[0], target[1], height], target, view_width: width, near: 0.05, far: 50 } });
export const sun = (illuminance: number, rot: V3, params: JsonObject = {}): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: true, ...params }, at: { rot } });
export const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const WHITE_AMBIENT_SKY: JsonObject = { kind: 'sky@1', params: { top: [0.6, 0.6, 0.6, 1], low: [0.6, 0.6, 0.6, 1], ambient_top: [1, 1, 1], ambient_low: [1, 1, 1] } };
export const materialOp = (about: string, steps: JsonObject, outputs: JsonObject): JsonObject =>
  ({ kind: 'gpu.material@1', params: { about, origin: 'composed', inputs: {}, steps, outputs, cost: { ns_per_px: 50 } } });
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Generated by the #475 acceptance suite' };
export function channel(path: string, keys: [number, number][]): JsonObject {
  const k: JsonObject = {};
  keys.forEach(([t, value], i) => { k[`k${i}`] = { t: `${t}s`, value, interp: 'linear' }; });
  return { target: path, type: 'f32', keys: k };
}
export const meshItem = (sha: string, pos: V3, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos }, ...extra });
export const meshAssets = (entries: Record<string, string>): JsonObject =>
  Object.fromEntries(Object.entries(entries).map(([id, sha]) => [id, { sha256: sha, kind: 'mesh', license: LICENSE }]));
