import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { arr, isObject, notReference, obj, runGpu, shown, type JsonObject, type JsonValue } from '../2033/helpers.ts';
import { LOOK, WRITER } from '../1903/helpers.ts';

export { arr, isObject, notReference, obj, runGpu, shown, LOOK, WRITER };
export type { JsonObject, JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const ISSUE = 2888;
export const AC = {
  1: 'AC1 #2888.cc2d04d5',
  2: 'AC2 #2888.6f1bc79f',
  3: 'AC3 #2888.1b59ec47',
  4: 'AC4 #2888.1d04919e',
  5: 'AC5 #2888.b3b6fe89',
  6: 'AC6 #2888.4da6ac7b',
} as const;

export const CASCADES_MOST = 34_000_000;
export const CUBE_MOST = 3_200_000;
export const SPOT_MOST = 600_000;
export const WITHIN = 0.1;
export const ENVELOPE_PIXELS: [number, number] = [1280, 800];
export const EVERY_PASS_PIXELS: [number, number] = [1280, 800];
export const LOCAL_PIXELS: [number, number] = [256, 160];

export const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(2)} MB`;
export const tilde = (text: string): string => text.split(process.env['HOME'] ?? '\u0000').join('~');

export function skipOffReference(skip: (note?: string) => never): void {
  const why = notReference();
  if (why) skip(`INCONCLUSIVE: ${why}; this is not a pass`);
}

export function blocked(reason: string): never {
  throw Error(`BLOCKED: ${reason}; this is not a pass`);
}

export function everyPassDoc(sunShadow: boolean): JsonObject {
  const doc = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '2189', 'fixtures', 'every-pass.json'), 'utf8')) as JsonObject;
  const items = obj(doc['items'], 'the every-pass scene\'s items');
  const sun = obj(items['sun'], 'the every-pass scene\'s sun');
  items['sun'] = { ...sun, params: { ...obj(sun['params'], 'the sun\'s params'), shadow: sunShadow } };
  return doc;
}

export type LocalKind = 'point' | 'spot';
export const mapName = (kind: LocalKind): string => (kind === 'point' ? 'the point light\'s cube' : 'the spot\'s map');

export function localDoc(kind: LocalKind, shadow: boolean): JsonObject {
  const light: JsonObject = kind === 'point'
    ? { kind: 'light.point@1', params: { power: 40, radius: 0.05, color: [1, 1, 1], shadow }, at: { pos: [0.8, 2.6, -1] } }
    : { kind: 'light.spot@1', params: { power: 40, color: [1, 1, 1], shadow, outer: 45, inner: 40 }, at: { pos: [3, 3, 0], rot: [-90, 0, 0] } };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 0.8, 0], orbit: { azimuth: 30, elevation: 20, distance: 14 }, fov: 45, near: 0.1, far: 500 } },
    floor_mat: { kind: 'material@1', params: { base_color: [0.4, 0.4, 0.42, 1], roughness: 0.7 } },
    box_mat: { kind: 'material@1', params: { base_color: [0.7, 0.45, 0.3, 1], roughness: 0.6 } },
    floor: { kind: 'plate@1', params: { grid: [1, 1], size: [40, 40] }, at: { pos: [0, 0, 0] }, material: 'floor_mat' },
    box: { kind: 'mark.box@1', params: { size: [0.7, 0.7, 0.7] }, at: { pos: [3, 0.35, 0] }, material: 'box_mat' },
    key: light,
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { withIds[id] = { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title: `#2888 one shadowed ${kind}`, description: `A floor and a box under one ${kind} light, its shadow ${shadow ? 'on' : 'off'}.`, size: [...ENVELOPE_PIXELS], camera: 'cam', seed: ISSUE,
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, transport: { span: '10s' },
    light_policy: { shadowed: kind === 'point' ? { points: 1 } : { spots: 1 } },
    items: withIds,
  };
}

const PROBE = join(REPO, 'target', 'acceptance-2888-probe');
const CARGO_TOML = `[package]
name = "acceptance-2888-probe"
version = "0.0.0"
edition = "2021"
publish = false

[workspace]

[dependencies]
deep-canvas-scene3d = { path = "../../../crates/deep-canvas-scene3d" }
deep-gpu = { path = "../../../crates/deep-gpu" }
deep-scene3d-render = { path = "../../../crates/deep-scene3d-render" }
serde_json = "1"
`;

function buildProbe(): { bin: string; error: string } {
  const crate = join(PROBE, 'crate');
  mkdirSync(join(crate, 'src'), { recursive: true });
  writeFileSync(join(crate, 'Cargo.toml'), CARGO_TOML);
  copyFileSync(join(HERE, 'probe', 'main.rs'), join(crate, 'src', 'main.rs'));
  copyFileSync(join(REPO, 'Cargo.lock'), join(crate, 'Cargo.lock'));
  const args = ['build', '--offline', '--target-dir', join(PROBE, 'target')];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TERM_COLOR: 'never' };
  const run = spawnSync('cargo', args, { cwd: crate, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  if (run.error) return { bin: '', error: `cargo could not run: ${run.error.message}` };
  if (run.status !== 0) {
    const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n');
    return { bin: '', error: `cargo ${args.join(' ')} failed in the probe's crate: ${tilde(said.split(REPO).join('<repo>')).slice(-4000)}` };
  }
  return { bin: join(PROBE, 'target', 'debug', 'acceptance-2888-probe'), error: '' };
}

export function useProbe(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    if (notReference()) return;
    dir = mkdtempSync(join(tmpdir(), 'deep-2888-probe-'));
    const built = buildProbe();
    error = built.error;
    if (error === '') copyFileSync(built.bin, join(dir, 'probe'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, 'the probe builds against this checkout\'s deep-scene3d-render').toBe('');
    return join(dir, 'probe');
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2888-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export interface Held {
  name: string;
  drawn: boolean;
  held: number;
  cascaded: boolean;
  mirrorCascaded: boolean;
  localMaps: number;
  estimateFixed: number;
  raised: string[];
}

export function heldOnDevice(bin: string, docs: { name: string; doc: JsonObject; size: [number, number] }[]): Held[] {
  const run = spawnSync(bin, [], { cwd: REPO, input: JSON.stringify({ look: LOOK, docs }), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 1_200_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`the probe could not run: ${run.error.message}`);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  let answer: JsonValue = null;
  try { answer = JSON.parse(lines.at(-1) ?? 'null') as JsonValue; } catch { answer = null; }
  if (isObject(answer) && answer['code'] === 'no_device') blocked(`the probe found no GPU to draw on: ${shown(answer['reason'])}`);
  expect(run.status, `the probe exited 0 (${run.signal ?? 'no signal'}); stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${tilde(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const a = obj(answer, 'the probe\'s answer');
  expect(a['ok'], `the probe accepted the request: ${shown(a)}`).toBe(true);
  return arr(a['readings'], 'the probe\'s readings').map((value, i) => {
    const r = obj(value, `reading ${i}`);
    expect(r['refused'], `${String(r['name'])}: the document makes a scene`).toBeUndefined();
    if (r['held'] === null) blocked(`${String(r['name'])}: the device reports no allocated size (Metal's currentAllocatedSize), so its bytes can't be read`);
    return {
      name: String(r['name']), drawn: r['drawn'] === true, held: Number(r['held']), cascaded: r['cascaded'] === true, mirrorCascaded: r['mirror_cascaded'] === true,
      localMaps: Number(r['local_maps']), estimateFixed: Number(r['estimate_fixed']), raised: arr(r['raised'], 'raised').map(String),
    };
  });
}

export function cleanDraw(h: Held): void {
  expect(h.drawn, `${h.name}: the renderer drew a frame`).toBe(true);
  expect(h.raised, `${h.name}: the device raised no error`).toEqual([]);
}

export function writeDoc(dir: string, name: string, doc: JsonObject): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(doc));
  return path;
}

export interface Envelope { peak: number; estimate: number }

export function envelopeOf(bin: string, dir: string, name: string, doc: JsonObject): Envelope {
  const out = join(dir, name);
  mkdirSync(out, { recursive: true });
  const call: JsonObject = {
    call: 'envelope', look: LOOK, writer: WRITER, store: join(out, 'store'), scene: writeDoc(out, name, doc),
    render: { seconds: 1, pixels: [...ENVELOPE_PIXELS] }, first_frame_wait: false,
  };
  const [reply] = runGpu(bin, out, [call]);
  if (reply!['code'] === 'no_device') blocked(`${name}: deep-gpu found no GPU: ${shown(reply)}`);
  expect(reply!['code'], `${name}: the envelope at ${ENVELOPE_PIXELS.join(' × ')} is answered, not refused: ${shown(reply)}`).toBeUndefined();
  const row = arr(reply!['fixtures'], `${name}: the envelope's fixtures`).map((f, i) => obj(f, `fixtures[${i}]`)).find((f) => f['fixture'] === 'scene' && f['why'] !== 'not_run');
  expect(row, `${name}: the scene row was played: ${shown(reply)}`).toBeDefined();
  const gm = obj(row!['gpu_memory'], `${name}: the scene row's gpu_memory`);
  const peak = gm['peak_bytes'];
  const estimate = gm['estimate_bytes'];
  if (peak === null) blocked(`${name}: the device couldn't say what it held at its peak`);
  expect(typeof peak === 'number' && peak > 0, `${name}: gpu_memory.peak_bytes is a reading above 0, got ${shown(peak)}`).toBe(true);
  expect(typeof estimate === 'number' && estimate >= 0, `${name}: gpu_memory.estimate_bytes is a number of bytes, got ${shown(estimate)}`).toBe(true);
  return { peak: peak as number, estimate: estimate as number };
}

export const offBy = (value: number, of: number): number => (value - of) / of;
export const withinTenth = (value: number, of: number): boolean => Math.abs(value - of) <= WITHIN * of;
