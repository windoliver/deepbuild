import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type V3 = [number, number, number];
export type Size = [number, number];

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #4392.9a2708dd',
  2: 'AC2 #4392.0cc6bcab',
  3: 'AC3 #4392.906e7a61',
  4: 'AC4 #4392.3f072310',
} as const;

export const MODES = ['over', 'add', 'multiply', 'screen'] as const;
export type Mode = (typeof MODES)[number];

const shown = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1500) ?? 'undefined';
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(typeof value === 'object' && value !== null && !Array.isArray(value), `${what} is an object, got ${shown(value)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${shown(value)}`).toBe(true);
  return value as JsonValue[];
}
const objs = (v: JsonValue | undefined, what: string): JsonObject[] => arr(v, what).map((x, i) => obj(x, `${what}[${i}]`));
const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
export function requireMetal(): void {
  if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS's Metal device; this is ${process.platform}`);
}

const targetDir = (): string => process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
const CARGO_ARGS = ['build', '--locked', '--bin', 'deep-gpu', '--message-format=json'];
const LIBS = ['deep_canvas_effects', 'deep_effects_render', 'serde_json'] as const;

interface Built { error: string; libs: Map<string, string[]> }
function cargoBuild(): Built {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', ...CARGO_ARGS], { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, env });
  const libs = new Map<string, string[]>();
  if (run.error) return { error: `cargo could not run: ${run.error.message}`, libs };
  if (run.status !== 0) return { error: `cargo ${CARGO_ARGS.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|scripts\/lease|throttle/.test(l)).join('\n').slice(0, 4000)}`, libs };
  for (const line of run.stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    const m = JSON.parse(line) as JsonObject;
    if (m['reason'] !== 'compiler-artifact') continue;
    const target = m['target'] as JsonObject;
    const name = String(target['name']).replace(/-/g, '_');
    const rlibs = (m['filenames'] as string[]).filter((f) => f.endsWith('.rlib'));
    if (rlibs.length) libs.set(name, [...(libs.get(name) ?? []), ...rlibs]);
  }
  return { error: '', libs };
}

export function useBuild(): () => Built {
  let built: Built = { error: 'the build did not run', libs: new Map() };
  beforeAll(() => { built = cargoBuild(); }, 3_600_000);
  return () => {
    expect(built.error, `the workspace builds: cargo ${CARGO_ARGS.join(' ')}`).toBe('');
    return built;
  };
}

export function useGpu(build: () => Built): () => string {
  let dir = '';
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    build();
    if (!dir) {
      dir = mkdtempSync(join(tmpdir(), 'deep-4392-bin-'));
      copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
    }
    return join(dir, 'deep-gpu');
  };
}

export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4392-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => dir;
}

export function useFusionTests(build: () => Built): () => string {
  let dir = '';
  let error = '';
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    const { libs } = build();
    if (dir) {
      expect(error, 'fusion.rs compiles against the workspace\'s libraries').toBe('');
      return join(dir, 'acceptance_4392');
    }
    dir = mkdtempSync(join(tmpdir(), 'deep-4392-rs-'));
    const externs = LIBS.flatMap((name) => {
      const found = libs.get(name) ?? [];
      expect(found.length, `cargo built one ${name} rlib: ${found.join(', ')}`).toBe(1);
      return ['--extern', `${name}=${found[0]!}`];
    });
    const args = ['--edition', '2021', '--test', join(HERE, 'fusion.rs'), '-o', join(dir, 'acceptance_4392'), '-L', `dependency=${join(targetDir(), 'debug', 'deps')}`, ...externs];
    const run = spawnSync('rustc', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    error = run.error ? `rustc could not run: ${run.error.message}` : run.status === 0 ? '' : `rustc ${args.join(' ')} failed:\n${run.stderr.slice(0, 6000)}`;
    expect(error, 'fusion.rs compiles against the workspace\'s libraries').toBe('');
    return join(dir, 'acceptance_4392');
  };
}

export function rustTest(bin: string, name: string): void {
  const run = spawnSync(bin, [name, '--exact', '--test-threads', '1'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`${name}: ${run.error.message}`);
  const text = `${run.stdout}\n${run.stderr}`;
  expect(run.status, `fusion.rs ${name} passes:\n${text.slice(-6000)}`).toBe(0);
  expect(text, `fusion.rs ran ${name}`).toMatch(/test result: ok\. 1 passed/);
}

export function runGpu(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const name = 'deep-gpu run';
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], 'replies');
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies;
}

function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const p = join(dir, `${name}.json`);
  writeFileSync(p, JSON.stringify(value));
  return p;
}

export interface F32Image { width: number; height: number; at: (x: number, y: number) => [number, number, number, number] }
export function preTone(out: string, reply: JsonObject, size: Size, what: string): F32Image {
  answered(reply, what);
  const frame = objs(reply['frames'], `${what}: frames`).find((f) => f['frame'] === 0);
  expect(frame, `${what}: frame 0 is in the reply`).toBeDefined();
  const hash = frame!['pre_tone'];
  expect(hash, `${what}: pre_tone is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const file = readFileSync(join(out, `${hash as string}.f32`));
  expect(sha256(file), `${what}: pre_tone's file hashes to its name`).toBe(hash);
  expect(file.length, `${what}: pre_tone holds ${size[0]} × ${size[1]} f32 RGBA pixels`).toBe(size[0] * size[1] * 16);
  const o = (x: number, y: number): number => (y * size[0] + x) * 16;
  return { width: size[0], height: size[1], at: (x, y) => [file.readFloatLE(o(x, y)), file.readFloatLE(o(x, y) + 4), file.readFloatLE(o(x, y) + 8), file.readFloatLE(o(x, y) + 12)] };
}

export function operatorsByPass(reply: JsonObject, session: string, what: string): string[][] {
  answered(reply, what);
  for (const f of objs(reply['frames'], `${what}: frames`)) {
    const passes = objs(f['passes'] ?? [], `${what}: passes`)
      .filter((p) => p['session'] === session && Array.isArray(p['operators']) && (p['operators'] as JsonValue[]).length > 0)
      .map((p) => objs(p['operators'], `${what}: operators`).map((o) => String(o['operator'])));
    if (passes.length) return passes;
  }
  return expect.fail(`${what}: no frame reports ${session}'s operator passes: ${shown(reply['frames'])}`);
}

export const PLAIN_LOOK: JsonObject = {
  id: 'look-4392-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4392 acceptance look.',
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
};
export const WRITER = 'agent:sess-alpha';

export const view3dCall = (doc: string, size: Size): JsonObject => ({ call: 'view3d', look: PLAIN_LOOK, frames: 1, capture: [0], doc, size, targets: ['pre_tone'] });
export const liveCall = (doc: string, size: Size, session: string): JsonObject =>
  ({ call: 'live', look: PLAIN_LOOK, frames: 2, fps: 30, report: ['passes'], sessions: [{ session, writer: WRITER, doc, size }] });

const FRAME_COLOR: JsonObject = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };
function pixelPass(id: string, order: string, body: JsonObject, blend: string, fuse: 'pixel_wise' | 'none'): JsonObject {
  return {
    kind: 'gpu.pass@1', name: `Operator ${id}`,
    params: {
      origin: 'composed', about: `The #4392 fixture ${id}: a pixel-wise pass over the frame's color.`,
      inputs: { src: FRAME_COLOR },
      steps: {
        px: { op: 'pixel@1', args: {} },
        c: { op: 'load@1', args: { tex: 'src', ixy: 'px' } },
        rgb_r: { op: 'split@1', args: { x: 'c', pick: 'x' } }, rgb_g: { op: 'split@1', args: { x: 'c', pick: 'y' } }, rgb_b: { op: 'split@1', args: { x: 'c', pick: 'z' } },
        rgb: { op: 'compose@1', args: { x: 'rgb_r', y: 'rgb_g', z: 'rgb_b' } },
        ca: { op: 'split@1', args: { x: 'c', pick: 'w' } },
        ...body,
        o_r: { op: 'split@1', args: { x: 'res', pick: 'x' } }, o_g: { op: 'split@1', args: { x: 'res', pick: 'y' } }, o_b: { op: 'split@1', args: { x: 'res', pick: 'z' } },
        out: { op: 'compose@1', args: { x: 'o_r', y: 'o_g', z: 'o_b', w: 'oa' } },
      },
      outputs: { color: 'out', blend },
      chain: 'effects', order, resolution: 'full', cost: { ns_per_px: 0.1 }, fallback: 'look',
      ...(fuse === 'none' ? { fuse } : {}),
    },
  };
}
export const tintPass = (blend: string, fuse: 'pixel_wise' | 'none'): JsonObject => pixelPass('tint', 'a0', {
  ha: { op: 'mul@1', args: { a: 'ca', b: 0.5 } }, oa: { op: 'add@1', args: { a: 'ha', b: 0.25 } },
  g: { op: 'mul@1', args: { a: 'rgb', b: 0.8 } }, g2: { op: 'add@1', args: { a: 'g', b: 0.1 } },
  res: { op: 'mul@1', args: { a: 'g2', b: 'oa' } },
}, blend, fuse);
export const gradePass = (fuse: 'pixel_wise' | 'none'): JsonObject => pixelPass('grade', 'a1', {
  sq: { op: 'mul@1', args: { a: 'rgb', b: 'rgb' } }, s2: { op: 'mul@1', args: { a: 'sq', b: 0.9 } },
  res: { op: 'add@1', args: { a: 's2', b: 0.05 } }, oa: { op: 'add@1', args: { a: 'ca', b: 0 } },
}, 'replace', fuse);

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SCENE = { size: [240, 120] as Size, pxPerM: 100, cell: 30 };
export function chainDoc(id: string, blend: string, fuse: 'pixel_wise' | 'none', live: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: SCENE.size[0] / SCENE.pxPerM, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
  };
  const rnd = seeded(4392);
  const m = SCENE.cell / SCENE.pxPerM;
  for (let row = 0; row < SCENE.size[1] / SCENE.cell; row++) {
    for (let col = 0; col < SCENE.size[0] / SCENE.cell; col++) {
      items[`m${row}_${col}`] = { kind: 'material@1', params: { base_color: [0.05 + 0.9 * rnd(), 0.05 + 0.9 * rnd(), 0.05 + 0.9 * rnd(), 1], unlit: true } };
      const cx = (col + 0.5) * m - SCENE.size[0] / SCENE.pxPerM / 2;
      const cy = SCENE.size[1] / SCENE.pxPerM / 2 - (row + 0.5) * m;
      items[`b${row}_${col}`] = { kind: 'mark.box@1', params: { size: [m, m, 0.02] }, at: { pos: [cx, cy, 0] }, material: `m${row}_${col}` };
    }
  }
  items['tint'] = tintPass(blend, fuse);
  items['grade'] = gradePass(fuse);
  const withIds: JsonObject = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...(live ? {} : { layer: 'main' }), ...item };
  return {
    format: 1, ...(live ? {} : { id }), profile: 'scene', title: id, description: `${id}: a #4392 acceptance fixture.`, size: SCENE.size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    ...(live ? {} : { layers: { main: { writer: WRITER, title: 'main', order: 'a0' } } }), items: withIds,
  };
}
