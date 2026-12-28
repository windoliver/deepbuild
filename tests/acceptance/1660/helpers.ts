import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { arr, decodePng, inconclusive, obj, sha256, shown, str, type JsonObject, type JsonValue } from '../423/helpers.ts';
import { look as sampledLook } from '../419/helpers.ts';

export type { JsonObject };

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #1660.7e3dfc90',
  2: 'AC2 #1660.fac980db',
  3: 'AC3 #1660.8e61d607',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`ambient occlusion draws on macOS's Metal device, the reference platform; this is ${process.platform}`);
}
function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} fails the check, but the check found nothing wrong`).toBeGreaterThan(0);
  for (const n of names) expect(failures.some((f) => f.includes(n)), `${what}: a failure names ${n}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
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
function leasedBuild(): string {
  const r = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--locked', ...GPU_BUILD], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv() });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (/no grant/i.test(said) && r.status !== 0) inconclusive(`the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}`);
  return r.status === 0 ? '' : `scripts/lease cargo build --locked ${GPU_BUILD.join(' ')} failed: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-1660-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => { expect(error, 'deep-gpu builds with the test seam').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1660-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export type Planted = 'ao_without_normal_offset' | 'ao_counts_behind_silhouette' | 'ao_rays_without_offset';
const HARDWARE_YES = { hardware: 'yes', emulated: 'no' };

function runGpu(bin: string, out: string, calls: JsonObject[], o: { planted?: Planted | undefined; rays?: boolean }): JsonObject[] {
  const args = [
    'run',
    ...(o.rays ? ['--ray-verdicts', writeJson(out, 'verdicts', HARDWARE_YES)] : []),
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
export function runScreenSpace(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  return runGpu(bin, out, calls, { planted });
}
export function runWithRays(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const [adapter, ...rest] = runGpu(bin, out, [{ call: 'adapter' }, ...calls], { planted, rays: true });
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`the adapter ${shown(adapter!['name'])} grants no ray queries (it grants ${shown(granted)}, ray class ${shown(adapter!['ray_class'])}), so ray-traced occlusion can't be drawn on it`);
  return rest;
}

export const RADIUS = 0.5;
const FOV = 40;
export const PLANE_SIZE: [number, number] = [640, 480];
export const SPHERE_SIZE: [number, number] = [512, 512];
const PLANE_DISTANCE = 6;
const SPHERE_DISTANCE = 6;
export const GRAZING = [10, 45, 80] as const;
export interface ScreenSpace { samples: 8 | 16; resolution: 'half' | 'full' }
export const SCREEN_SPACE: ScreenSpace[] = [
  { samples: 8, resolution: 'half' }, { samples: 8, resolution: 'full' }, { samples: 16, resolution: 'half' }, { samples: 16, resolution: 'full' },
];
export const screenSpaceName = (ao: ScreenSpace): string => `screen-space occlusion at ${ao.samples} samples, ${ao.resolution} resolution`;

const lookWith = (ao: ScreenSpace | 'none'): JsonObject => ({
  ...sampledLook({ live: 1, export: 1 }),
  ao: ao === 'none' ? 'none' : { radius: RADIUS, strength: 1, samples: ao.samples, resolution: ao.resolution, multi_bounce: true, specular: true },
});
const AGENT = 'agent:sess-alpha';
function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #1660 acceptance fixture.`, size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } },
    light_policy: { rays: 'auto', effects: ['ao'], ao: { length: RADIUS } }, items: withIds,
  };
}
const camera = (elevation: number, distance: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', target: [0, 0, 0], orbit: { azimuth: 0, elevation, distance }, fov: FOV } });
const UNIFORM_AMBIENT: JsonObject = { kind: 'sky@1', params: { top: [0.6, 0.6, 0.6, 1], low: [0.6, 0.6, 0.6, 1], ambient_top: [1, 1, 1], ambient_low: [1, 1, 1] } };
const MATTE: JsonObject = { kind: 'material@1', params: { base_color: [0.8, 0.8, 0.8, 1], roughness: 1, specular_level: 0 } };

export const planeDoc = (elevation: number): JsonObject => sceneDoc(`plane-${elevation}`, PLANE_SIZE, {
  cam: camera(elevation, PLANE_DISTANCE), sky: UNIFORM_AMBIENT, matte: MATTE,
  ground: { kind: 'mark.box@1', params: { size: [100, 0.1, 100] }, at: { pos: [0, -0.05, 0] }, material: 'matte' },
});
export const sphereDoc = (): JsonObject => sceneDoc('sphere', SPHERE_SIZE, {
  cam: camera(20, SPHERE_DISTANCE), sky: UNIFORM_AMBIENT, matte: MATTE,
  ball: { kind: 'mark.sphere@1', params: { size: [2, 2, 2] }, at: { pos: [0, 0, 0] }, material: 'matte' },
});

const drawCall = (doc: string, size: [number, number], extra: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, size, frames: 1, capture: [0], targets: ['linear', 'ids'], ...extra });
export const occlusionOff = (doc: string, size: [number, number]): JsonObject => drawCall(doc, size, { look: lookWith('none'), rays: 'off' });
export const screenSpace = (doc: string, size: [number, number], ao: ScreenSpace): JsonObject => drawCall(doc, size, { look: lookWith(ao), rays: 'off' });
export const rayTraced = (doc: string, size: [number, number]): JsonObject => drawCall(doc, size, { look: lookWith(SCREEN_SPACE[0]!), receipt: true });

export function expectRays(reply: JsonObject, what: string): void {
  const receipt = obj(reply['receipt'], `${what}: the receipt`);
  expect(str(receipt['light'], `${what}: receipt.light`), `${what}: the receipt names rays as the light that drew it`).toBe('rays');
}

export interface Drawn { width: number; height: number; linear: Float32Array; ids: (x: number, y: number) => string | null }
function readNamed(out: string, hash: JsonValue | undefined, ext: string, what: string): Buffer {
  expect(hash, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(hash)}.${ext}`));
  expect(sha256(file), `${what}'s file hashes to its name`).toBe(hash);
  return file;
}
export function drawnOf(out: string, reply: JsonObject, size: [number, number], what: string): Drawn {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${tilde(shown(reply))}`).toBeUndefined();
  const frame = arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`)).find((f) => f['frame'] === 0);
  expect(frame, `${what}: frame 0 is in the reply`).toBeDefined();
  const [width, height] = size;
  const bytes = readNamed(out, frame!['linear'], 'f32', `${what}: the linear target`);
  expect(bytes.length, `${what}: the linear target holds ${width} × ${height} f32 RGBA pixels`).toBe(width * height * 16);
  const linear = new Float32Array(width * height * 4);
  for (let i = 0; i < linear.length; i++) linear[i] = bytes.readFloatLE(i * 4);
  const png = decodePng(readNamed(out, frame!['ids'], 'png', `${what}: the object-ID target`));
  expect([png.width, png.height], `${what}: the object-ID target is the frame's size`).toEqual([width, height]);
  const picks = obj(frame!['picks'], `${what}: picks`);
  const ids = (x: number, y: number): string | null => {
    if (x < 0 || y < 0 || x >= width || y >= height) return null;
    const o = (y * width + x) * 4;
    const pick = (png.rgba[o]! + png.rgba[o + 1]! * 256 + png.rgba[o + 2]! * 65_536 + png.rgba[o + 3]! * 16_777_216) >>> 0;
    if (pick === 0) return null;
    const id = picks[String(pick)];
    return typeof id === 'string' ? id : `unknown:${pick}`;
  };
  return { width, height, linear, ids };
}

const toRad = (deg: number): number => (deg * Math.PI) / 180;
export function occlusionRadiusPx(elevation: number, y: number): number {
  const [width, height] = PLANE_SIZE;
  const focal = Math.max(width, height) / 2 / Math.tan(toRad(FOV / 2));
  const s = Math.sin(toRad(elevation)); const c = Math.cos(toRad(elevation));
  const down = s - ((height / 2 - (y + 0.5)) / focal) * c;
  if (down <= 0) return Infinity;
  const depth = (PLANE_DISTANCE * s) / down;
  return (RADIUS * focal) / depth;
}
export function planeMask(elevation: number, reference: Drawn): (x: number, y: number) => boolean {
  return (x, y) => {
    if (reference.ids(x, y) !== 'ground') return false;
    const fromEdge = Math.min(x + 0.5, reference.width - x - 0.5, y + 0.5, reference.height - y - 0.5);
    return fromEdge > occlusionRadiusPx(elevation, y);
  };
}
export function moreThan2pxInside(reference: Drawn, id: string): (x: number, y: number) => boolean {
  return (x, y) => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy <= 4 && reference.ids(x + dx, y + dy) !== id) return false;
    }
    return true;
  };
}

const fmt = (x: number): string => String(Number(x.toFixed(5)));
const MIN_PIXELS = 10_000;
export function offByMoreThan1Percent(reference: Drawn, drawn: Drawn, judged: (x: number, y: number) => boolean, label: string, pixels: string): string | null {
  let checked = 0; let lit = 0; let darker = 0; let brighter = 0; let unreadable = 0;
  let worst = { x: 0, y: 0, rel: 0, got: [0, 0, 0], want: [0, 0, 0] };
  for (let y = 0; y < reference.height; y++) for (let x = 0; x < reference.width; x++) {
    if (!judged(x, y)) continue;
    checked++;
    const o = (y * reference.width + x) * 4;
    const want = [reference.linear[o]!, reference.linear[o + 1]!, reference.linear[o + 2]!];
    const got = [drawn.linear[o]!, drawn.linear[o + 1]!, drawn.linear[o + 2]!];
    lit += 0.2126 * want[0]! + 0.7152 * want[1]! + 0.0722 * want[2]!;
    if (!got.every(Number.isFinite)) { unreadable++; continue; }
    const rels = [0, 1, 2].map((k) => (got[k]! - want[k]!) / want[k]!);
    const rel = rels.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
    if (!(Math.abs(rel) <= 0.01)) {
      if (rel < 0) darker++; else brighter++;
      if (!(Math.abs(rel) <= Math.abs(worst.rel))) worst = { x, y, rel, got, want };
    }
  }
  expect(checked, `${label}: at least ${MIN_PIXELS} ${pixels} are judged`).toBeGreaterThanOrEqual(MIN_PIXELS);
  expect(lit / checked, `${label}: the uniform ambient lights the judged ${pixels} with occlusion off (mean linear luminance)`).toBeGreaterThan(0.01);
  if (darker + brighter + unreadable === 0) return null;
  const counts = [darker ? `${darker} darker` : '', brighter ? `${brighter} brighter` : '', unreadable ? `${unreadable} not finite` : ''].filter(Boolean).join(', ');
  return `${label}: of ${checked} ${pixels}, ${counts} than with occlusion off by more than 1%; the worst, (${worst.x}, ${worst.y}), reads [${worst.got.map(fmt).join(', ')}] against [${worst.want.map(fmt).join(', ')}] (${fmt(100 * worst.rel)}%)`;
}
