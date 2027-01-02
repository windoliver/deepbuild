import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];
type Size = [number, number];

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC1 = 'AC1 #4005.65ff9735';
export const TIMEOUT = 7_200_000;
const WAIT_MINUTES = '60';

export const SEEDS = [4005, 4006, 4007, 4008, 4009, 4010, 4011, 4012] as const;
const REFERENCE_SEED = 40_050;
export const SUN_LX = 1;
export const RADIUS = 0.1;
const CENTRE_HEIGHT = 0.2;
const FLOOR_SIDE = 0.4;
export const GRID = 80;
const CELL_SIDE = FLOOR_SIDE / GRID;
const UNDER_GLASS = 0.9 * RADIUS;
export const CORE_LX = 2 * SUN_LX;
export const FLUX_THROUGH_THE_BALL = SUN_LX * Math.PI * RADIUS * RADIUS;

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown, max = 1500): string => { const s = JSON.stringify(v) ?? String(v); return tilde(s.length > max ? `${s.slice(0, max)}…` : s); };
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function arr(v: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return v as JsonValue[];
}
function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function cleanEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('GIT_')) env[k] = v;
  return {
    ...env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES, ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}), ...extra,
  };
}
function leasedBuild(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: cleanEnv({ CARGO_TARGET_DIR: TARGET }) });
  if (r.status === 0) return '';
  const said = tilde(`${r.error?.message ?? ''}\n${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-4000);
  if (/no grant/i.test(said)) return `INCONCLUSIVE: the build never started: no build grant within ${WAIT_MINUTES} minutes: ${said}; this is not a pass`;
  return `scripts/lease ${args.join(' ')} failed: ${said}`;
}

export type Final = 'guided' | 'unguided' | 'reference';
const PATHS: Record<Final, JsonObject> = {
  guided: { samples: 64, unbiased: true, caustics: { enabled: true } },
  unguided: { samples: 64, unbiased: true },
  reference: { samples: 16_384, unbiased: true },
};
const SEEDS_OF: Record<Final, readonly number[]> = { guided: SEEDS, unguided: SEEDS, reference: [REFERENCE_SEED] };
const NAMED: Record<Final, string> = {
  guided: '64 samples with path.caustics',
  unguided: '64 unbiased samples without path.caustics',
  reference: 'the 16,384-sample unbiased reference',
};

export type Floor = Float64Array;
export interface Finals { floors: (final: Final) => Floor[] }
export function useFinals(): Finals {
  let bin = ''; let dir = ''; let buildError = '';
  const kept = new Map<Final, { floors?: Floor[]; error?: unknown }>();
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-4005-65ff9735-'));
    buildError = leasedBuild();
    if (buildError === '') { bin = join(dir, 'deep-gpu'); copyFileSync(join(TARGET, 'debug', 'deep-gpu'), bin); }
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return {
    floors: (final) => {
      if (process.platform !== 'darwin') blocked(`a final traces rays on macOS's Metal device; this is ${process.platform}`);
      if (buildError.startsWith('INCONCLUSIVE:')) expect.fail(buildError);
      expect(buildError, 'deep-gpu builds with the test seam').toBe('');
      const had = kept.get(final);
      if (had?.floors) return had.floors;
      if (had) throw had.error;
      try {
        const floors = renderFloors(bin, join(dir, final), final);
        kept.set(final, { floors });
        return floors;
      } catch (error) {
        kept.set(final, { error });
        throw error;
      }
    },
  };
}

function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
const SIZE: Size = [32, 32];
const FLOOR_READ: JsonObject = { item: 'floor', face: '+y', grid: [GRID, GRID] };
const LIT_ONLY_IN_THE_FINAL = { iou: 0.9, exposure: 20 };
function finalCall(doc: string, final: Final): JsonObject {
  return {
    call: 'view3d', class: 'export', doc, look: look(), size: SIZE, fps: 30, from: 0, frames: 1, capture: 'every', targets: ['final'], receipt: true,
    export: { frames: 'path_traced', path: { ...PATHS[final], irradiance: [FLOOR_READ] }, match: { ...LIT_ONLY_IN_THE_FINAL } },
  };
}
function renderFloors(bin: string, out: string, final: Final): Floor[] {
  mkdirSync(out, { recursive: true });
  const seeds = SEEDS_OF[final];
  const calls = seeds.map((seed) => finalCall(writeJson(out, `ball-on-floor-${seed}`, ballOnFloor(seed)), final));
  const args = ['run', '--ray-verdicts', writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' })];
  const name = `deep-gpu ${tilde(args.join(' '))} for ${NAMED[final]}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, ...calls] })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 6_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(stdout.trim()) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${shown(answer)}`).toBe(true);
  const [adapter, ...replies] = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  const granted = Array.isArray(adapter!['granted']) ? adapter!['granted'] : [];
  if (!granted.includes('ray_query')) blocked(`this Mac's adapter grants no ray queries (granted ${shown(granted)}), so no final can be traced here`);
  return replies.map((reply, k) => floorLuminanceOf(out, reply, `${NAMED[final]} at seed ${seeds[k]}`));
}
function floorLuminanceOf(out: string, reply: JsonObject, what: string): Floor {
  expect(reply['code'], `${what}: the final was answered, not refused, failed or blocked: ${shown(reply)}`).toBeUndefined();
  const receipt = obj(obj(reply['receipt'], `${what}: the receipt`)['final'], `${what}: receipt.final`);
  const reads = arr(receipt['irradiance'], `${what}: receipt.final.irradiance`).map((x, i) => obj(x, `${what}: receipt.final.irradiance[${i}]`));
  const read = reads.find((r) => r['item'] === 'floor' && r['face'] === '+y');
  expect(read, `${what}: receipt.final.irradiance reads the floor's +y face: ${shown(reads)}`).toBeDefined();
  expect(read!['grid'], `${what}: the floor is read as a ${GRID} × ${GRID} grid`).toEqual([GRID, GRID]);
  const cells = read!['cells'];
  expect(cells, `${what}: the floor's cells are named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${String(cells)}.f32`));
  expect(sha256(file), `${what}: the cells' file hashes to its name`).toBe(cells);
  expect(file.length, `${what}: the cells' file holds ${GRID} × ${GRID} RGB f32 cells`).toBe(GRID * GRID * 12);
  const luminance = new Float64Array(GRID * GRID);
  const bad: string[] = [];
  for (let c = 0; c < GRID * GRID; c++) {
    const rgb: V3 = [file.readFloatLE(c * 12), file.readFloatLE(c * 12 + 4), file.readFloatLE(c * 12 + 8)];
    if (!rgb.every((x) => Number.isFinite(x) && x >= 0)) bad.push(`cell ${c % GRID}, ${Math.floor(c / GRID)} holds ${rgb.join(', ')}`);
    luminance[c] = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  expect(bad, `${what}: every cell holds a finite irradiance of at least 0 lx`).toEqual([]);
  return luminance;
}

function cellCentreXz(c: number): [number, number] {
  return [-FLOOR_SIDE / 2 + ((c % GRID) + 0.5) * CELL_SIDE, -FLOOR_SIDE / 2 + (Math.floor(c / GRID) + 0.5) * CELL_SIDE];
}
export function cellsUnderTheGlass(): number[] {
  return Array.from({ length: GRID * GRID }, (_, c) => c).filter((c) => Math.hypot(...cellCentreXz(c)) < UNDER_GLASS);
}
export function causticFluxLm(floor: Floor): number {
  return cellsUnderTheGlass().reduce((sum, c) => sum + floor[c]! * CELL_SIDE * CELL_SIDE, 0);
}
export function causticCore(reference: Floor): number[] {
  return cellsUnderTheGlass().filter((c) => reference[c]! >= CORE_LX);
}
export function meanAcrossSeedVariance(floors: readonly Floor[], cells: readonly number[]): number {
  const n = floors.length;
  const variances = cells.map((c) => {
    const values = floors.map((f) => f[c]!);
    const mean = values.reduce((a, b) => a + b, 0) / n;
    return values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1);
  });
  return variances.reduce((a, b) => a + b, 0) / variances.length;
}
export const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

function look(): JsonObject {
  return {
    id: 'look-4005-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4005 acceptance look: no tone map, an exposure of scale 1.',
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
function ballOnFloor(seed: number): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0.35, 0.45, 0.35], target: [0, 0.05, 0], fov: 50, near: 0.05, far: 20 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    white: { kind: 'material@1', params: { base_color: [0.8, 0.8, 0.8, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 } },
    glass: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5, caustics: true } },
    floor: { kind: 'mark.box@1', params: { size: [FLOOR_SIDE, 0.05, FLOOR_SIDE] }, at: { pos: [0, -0.025, 0] }, material: 'white' },
    ball: { kind: 'ball@1', params: { radius: RADIUS, segments: 256 }, at: { pos: [0, CENTRE_HEIGHT, 0] }, material: 'glass' },
    sun: { kind: 'light.sun@1', params: { illuminance: SUN_LX, color: [1, 1, 1], shadow: true, angle: 0.5 }, at: { rot: [-90, 0, 0] } },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id: `ball-on-floor-${seed}`, profile: 'scene', title: 'A glass ball over a white floor under a 0.5° sun', description: 'A #4005 acceptance fixture: a glass ball focusing a 0.5° sun onto a diffuse floor.',
    size: SIZE, camera: 'cam', seed, transport: { span: '1s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-4005', title: 'main', order: 'a0' } }, items: withIds,
  };
}
