import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];
type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');
export const AC = {
  1: 'AC1 #4002.da8e04e4',
  2: 'AC2 #4002.dde6ba9d',
  3: 'AC3 #4002.2bf85196',
  4: 'AC4 #4002.333e035e',
} as const;
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown, max = 600): string => { const s = JSON.stringify(v) ?? String(v); return s.length > max ? `${s.slice(0, max)}…` : s; };
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${tilde(shown(v))}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${tilde(shown(v))}`).toBe(true);
  return v as JsonValue[];
}
function num(v: JsonValue | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isFinite(v), `${what} is a finite number: ${tilde(shown(v))}`).toBe(true);
  return v as number;
}
function digest(v: JsonValue | undefined, what: string): string {
  expect(v, `${what} is a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  return v as string;
}
function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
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
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  const said = tilde(quiet(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`)).slice(-4000);
  if (r.status === 0) return '';
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = '';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-4002-bin-'));
    error = leasedBuild();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device; this is ${process.platform}`);
    if (error.startsWith('INCONCLUSIVE:')) expect.fail(error);
    expect(error, 'deep-gpu builds with the test seam').toBe('');
    return join(dir, 'deep-gpu');
  };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4002-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}
export function sub(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}
function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export type Planted = 'train_in_completion_order' | 'tree_kept_from_previous_frame';
export interface RunOptions { threads?: number; planted?: Planted | undefined }
function runFinals(bin: string, out: string, calls: JsonObject[], o: RunOptions): JsonObject[] {
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' }),
    ...(o.threads ? ['--training-threads', String(o.threads)] : []), ...(o.planted ? ['--planted', o.planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, ...calls] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(stdout.trim()) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const [adapter, ...rest] = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(rest.length, `${name}: one reply per call`).toBe(calls.length);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  rest.forEach((reply, i) => expect(reply['code'], `${name}: call ${i} answered, not refused, failed or blocked: ${tilde(shown(reply, 1500))}`).toBeUndefined());
  return rest;
}

export interface Guiding { train_samples?: number; max_nodes?: number; bsdf_fraction?: number }
export interface FinalOptions { guiding: Guiding; from: number; frames: number }
const SIZE: Size = [160, 96];
const PATH = { samples: 64, bounces: 4 };
const LIT_ONLY_IN_THE_FINAL = { iou: 0.9, exposure: 20 };
function finalCall(doc: string, o: FinalOptions): JsonObject {
  return {
    call: 'view3d', class: 'export', doc, look: look(), size: SIZE, fps: 30, from: o.from, frames: o.frames,
    capture: 'every', targets: ['final'], receipt: true,
    export: { frames: 'path_traced', path: { ...PATH, guiding: { ...o.guiding } }, match: { ...LIT_ONLY_IN_THE_FINAL } },
  };
}

export interface FrameTree { tree: string; nodes: number; frameHash: string }
function treesOf(reply: JsonObject, o: FinalOptions, what: string): Map<number, FrameTree> {
  const receipt = obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
  const lists = {
    guiding_tree_sha256: arr(receipt['guiding_tree_sha256'], `${what}: receipt.final.guiding_tree_sha256`),
    guiding_nodes: arr(receipt['guiding_nodes'], `${what}: receipt.final.guiding_nodes`),
    frame_hashes: arr(receipt['frame_hashes'], `${what}: receipt.final.frame_hashes`),
  };
  for (const [field, list] of Object.entries(lists)) expect(list.length, `${what}: ${field} holds one entry a frame`).toBe(o.frames);
  return new Map(Array.from({ length: o.frames }, (_, k) => {
    const n = o.from + k;
    return [n, {
      tree: digest(lists.guiding_tree_sha256[k], `${what}: frame ${n}'s guiding_tree_sha256`),
      nodes: num(lists.guiding_nodes[k], `${what}: frame ${n}'s guiding_nodes`),
      frameHash: digest(lists.frame_hashes[k], `${what}: frame ${n}'s frame hash`),
    }];
  }));
}
export function renderTrees(bin: string, out: string, o: FinalOptions, run: RunOptions = {}): Map<number, FrameTree> {
  const [reply] = runFinals(bin, out, [finalCall(writeJson(out, 'room', roomDoc()), o)], run);
  const how = `${run.threads ? ` on ${run.threads} training threads` : ''}${run.planted ? ` under ${run.planted}` : ''}`;
  return treesOf(reply!, o, `frames ${o.from} to ${o.from + o.frames - 1}${how}`);
}
export function treeDifferences(a: FrameTree | undefined, b: FrameTree | undefined, what: string, withNodes: boolean): string[] {
  expect(a, `${what}: the first render has the frame`).toBeDefined();
  expect(b, `${what}: the second render has the frame`).toBeDefined();
  return [
    ...(a!.tree === b!.tree ? [] : [`${what}: guiding_tree_sha256 differs: ${a!.tree} against ${b!.tree}`]),
    ...(!withNodes || a!.nodes === b!.nodes ? [] : [`${what}: guiding_nodes differs: ${a!.nodes} against ${b!.nodes}`]),
  ];
}

export const GUIDED: FinalOptions = { guiding: {}, from: 0, frames: 1 };
export function frame15AloneAgainstSequence(bin: string, dir: string, planted?: Planted): string[] {
  const sequence = renderTrees(bin, sub(dir, 'sequence'), { ...GUIDED, from: 0, frames: 30 }, { planted });
  const alone = renderTrees(bin, sub(dir, 'alone'), { ...GUIDED, from: 15, frames: 1 }, { planted });
  const still = sequence.get(14)?.tree === sequence.get(15)?.tree ? [`frames 14 and 15 of the panning sequence share one guiding_tree_sha256, ${sequence.get(15)?.tree}`] : [];
  return [...still, ...treeDifferences(alone.get(15), sequence.get(15), 'frame 15 alone against frame 15 of 30', false)];
}
export function oneAgainstEightThreads(bin: string, dir: string, planted?: Planted): string[] {
  const one = renderTrees(bin, sub(dir, 'one'), { ...GUIDED, from: 15 }, { threads: 1, planted });
  const eight = renderTrees(bin, sub(dir, 'eight'), { ...GUIDED, from: 15 }, { threads: 8, planted });
  return treeDifferences(one.get(15), eight.get(15), 'frame 15 trained on 1 thread against 8 threads', true);
}

const GRID = { z: 512, phi: 1024 } as const;
function equalAreaDirections(): Buffer {
  const bytes = Buffer.alloc(GRID.z * GRID.phi * 12);
  for (let i = 0; i < GRID.z; i++) for (let j = 0; j < GRID.phi; j++) {
    const z = -1 + ((i + 0.5) * 2) / GRID.z; const phi = ((j + 0.5) * 2 * Math.PI) / GRID.phi; const r = Math.sqrt(1 - z * z);
    const o = (i * GRID.phi + j) * 12;
    bytes.writeFloatLE(r * Math.cos(phi), o); bytes.writeFloatLE(r * Math.sin(phi), o + 4); bytes.writeFloatLE(z, o + 8);
  }
  return bytes;
}
export interface Lobes { tree: string; nodes: number; integrals: number[]; notFinite: number }
export function integrateLobes(bin: string, out: string, o: FinalOptions, frame: number): Lobes {
  const directions = join(out, 'directions.f32');
  writeFileSync(directions, equalAreaDirections());
  const [reply] = runFinals(bin, out, [{ ...finalCall(writeJson(out, 'room', roomDoc()), o), call: 'final_guiding', frame, directions }], {});
  const what = `the guiding tree of frame ${frame}`; const count = GRID.z * GRID.phi;
  const lobes = num(reply!['lobes'], `${what}: lobes`);
  expect(lobes, `${what} has at least one directional lobe`).toBeGreaterThan(0);
  const sha = digest(reply!['pdf'], `${what}: the lobes' pdf file`); const path = join(out, `${sha}.f32`); const file = readFileSync(path);
  expect(sha256(file), `${what}: the pdf file hashes to its name`).toBe(sha);
  expect(file.length, `${what}: the pdf file holds one f32 a lobe and a direction`).toBe(lobes * count * 4);
  rmSync(path);
  const cell = (4 * Math.PI) / count; let notFinite = 0;
  const integrals = Array.from({ length: lobes }, (_, l) => {
    let sum = 0;
    for (let d = 0; d < count; d++) { const p = file.readFloatLE((l * count + d) * 4); if (Number.isFinite(p) && p >= 0) sum += p; else notFinite += 1; }
    return sum * cell;
  });
  return { tree: digest(reply!['tree'], `${what}: tree`), nodes: num(reply!['nodes'], `${what}: nodes`), integrals, notFinite };
}

function look(): JsonObject {
  return {
    id: 'look-4002-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4002 acceptance look: no tone map, an exposure of scale 1.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
    themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}
const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
const matte = (rgb: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...rgb, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 } });
function roomDoc(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [-0.4, 1, 2.6], target: [0, 0.8, 0], fov: 50, near: 0.05, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    white: matte([0.8, 0.8, 0.8]), red: matte([0.7, 0.1, 0.08]), green: matte([0.1, 0.6, 0.12]),
    floor: box([2, 0.05, 2], [0, -0.025, 0], 'white'), ceiling: box([2, 0.05, 2], [0, 2.025, 0], 'white'), back: box([2, 2, 0.05], [0, 1, -1.025], 'white'),
    left: box([0.05, 2, 2], [-1.025, 1, 0], 'red'), right: box([0.05, 2, 2], [1.025, 1, 0], 'green'),
    tall: box([0.5, 1.2, 0.5], [-0.35, 0.6, -0.3], 'white'), short: box([0.5, 0.5, 0.5], [0.4, 0.25, 0.25], 'white'),
    lamp: { kind: 'light.point@1', params: { power: 300, color: [1, 1, 1], radius: 0.1, range: 40, shadow: true }, at: { pos: [0, 1.85, 0] } },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id: 'room', profile: 'scene', title: 'room', description: 'room: a #4002 acceptance fixture, a box lit by one lamp, its camera panning.',
    size: SIZE, camera: 'cam', seed: 4_002_400, transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
    channels: { pan: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: '0s', value: -0.4, interp: 'linear' }, k1: { t: '1s', value: 0.4, interp: 'linear' } } } },
  };
}
