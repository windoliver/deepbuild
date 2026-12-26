import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type Size = [number, number];

export const AC = {
  1: 'AC1 #4010.935b097d',
  2: 'AC2 #4010.2bdd6c2c',
  3: 'AC3 #4010.608dee43',
  4: 'AC4 #4010.573af821',
} as const;
export const TIMEOUT = 7_200_000;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BUILD_WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const shown = (v: unknown): string => tilde((JSON.stringify(v) ?? String(v)).slice(0, 1500));
const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
function obj(v: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(v), `${what} is an object: ${shown(v)}`).toBe(true);
  return v as JsonObject;
}
function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v), `${what} is a list: ${shown(v)}`).toBe(true);
  return (v as JsonValue[]).map((x, i) => obj(x, `${what}[${i}]`));
}
export function none(problems: readonly string[], what: string): void {
  expect(problems, `${what}:\n  ${problems.join('\n  ')}`).toEqual([]);
}
export function failsSaying(problems: readonly string[], said: readonly string[], what: string): void {
  for (const s of said) expect(problems.some((p) => p.includes(s)), `${what} fails the check, saying "${s}"; the check said:\n  ${problems.join('\n  ')}`).toBe(true);
}

const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
function buildWithTestSeam(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    env: {
      ...process.env, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? BUILD_WAIT_MINUTES, ...(existsSync(RUSTUP) ? { PATH: `${RUSTUP}:${process.env['PATH'] ?? ''}` } : {}),
    },
  });
  if (run.status === 0) return '';
  const said = tilde(`${run.error?.message ?? ''}\n${run.stdout ?? ''}\n${run.stderr ?? ''}`).slice(-4000);
  return `${/no grant/i.test(said) ? 'INCONCLUSIVE: the build got no grant' : 'the build failed'}: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = 'the build did not run';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-4010-bin-'));
    error = buildWithTestSeam();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => { expect(error, 'deep-gpu builds with the test seam').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-4010-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => dir;
}
function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export type Planted = 'final_lowers_its_own_graph' | 'group_steps_uncounted' | 'folds_in_half_precision' | 'graph_drawn_as_flattened';
function runCalls(bin: string, out: string, calls: JsonObject[], lane: string[], planted: Planted | undefined): JsonObject[] {
  const args = ['run', ...lane, ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${tilde(args.join(' '))}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.status, `${name} exited 0 (${run.signal ?? run.error?.message ?? 'no signal'}); it wrote ${tilde((run.stdout ?? '').slice(0, 1500))} and ${tilde((run.stderr ?? '').slice(-3000))}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], `${name}: replies`);
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}
function answered(reply: JsonObject, what: string): JsonObject {
  expect(reply['code'], `${what} was answered, not refused: ${shown(reply)}`).toBeUndefined();
  return reply;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const LOOK: JsonObject = {
  id: 'look-4010-plain', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4010 acceptance look: no tone map, an exposure of scale 1.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
};

const WRITER = 'agent:sess-4010';
export function sceneDoc(id: string, size: Size, budgetClass: 'figure' | 'showpiece', items: Record<string, JsonObject>): JsonObject {
  const placed = Object.entries(items).map(([key, item], k): [string, JsonObject] => [key, { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }]);
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4010 acceptance fixture.`, size, camera: 'cam', seed: 4010, transport: { span: '1s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: budgetClass }, layers: { main: { writer: WRITER, title: 'main', order: 'a0' } }, items: Object.fromEntries(placed),
  };
}
function asWritten(doc: JsonObject): JsonObject {
  const { id: _id, layers: _layers, ...rest } = doc;
  const items = Object.entries(rest['items'] as JsonObject).map(([key, item]) => { const { layer: _layer, ...own } = item as JsonObject; return [key, own]; });
  return { ...rest, items: Object.fromEntries(items) as JsonObject };
}
export const step = (op: string, args: JsonObject = {}): JsonObject => ({ op, args });
export const call = (group: string, args: JsonObject): JsonObject => step('use@1', { name: group, ...args });
export const group = (inputs: Record<string, string>, outputs: Record<string, string>, steps: Record<string, JsonObject>): JsonObject => ({
  kind: 'op.group@1', params: { about: 'A #4010 acceptance group.', inputs, outputs, steps },
});
export const operator = (steps: Record<string, JsonObject>, outputs: Record<string, string>, nsPerPx: number): JsonObject => ({
  kind: 'gpu.material@1', params: { origin: 'composed', about: 'A #4010 acceptance operator.', inputs: {}, steps, outputs, cost: { ns_per_px: nsPerPx } },
});
export const paintedMetal = (op: string): JsonObject => ({
  kind: 'material.slabs@1',
  params: {
    slabs: [
      { kind: 'conductor', color: [1, 1, 1], roughness: 0.5 },
      { kind: 'base', color: [0.1, 0.35, 0.5], roughness: 0.5 },
      { kind: 'dielectric', color: [1, 1, 1], ior: 1.5, roughness: 0.3 },
    ],
    op,
  },
});
export const FACE_TURN = 35;
export const LIT_FACE: Record<string, JsonObject> = {
  cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 6], target: [0, 0, 0], fov: 20, near: 0.1, far: 100 } },
  sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-40, 0, 0] } },
};
export const faceFillingTheFrame = (material: string): JsonObject => ({ kind: 'mark.box@1', params: { size: [6, 6, 0.2] }, at: { pos: [0, 0, 0], rot: [0, FACE_TURN, 0] }, material });

export interface Checked { state: string; issues: JsonObject[] }
export function check(bin: string, out: string, doc: JsonObject, planted?: Planted): Checked {
  const name = String(doc['id']);
  const session = { session: name, doc: writeJson(out, name, asWritten(doc)), size: doc['size']!, writer: WRITER };
  const [reply] = runCalls(bin, out, [{ call: 'live', look: LOOK, fps: 30, frames: 1, sessions: [session], events: [] }], ['--backend', 'noop'], planted);
  const row = objs(answered(reply!, name)['sessions'], `${name}: sessions`)[0]!;
  return { state: String(row['state']), issues: objs(row['issues'], `${name}: issues`) };
}
export function notAdmitted(name: string, checked: Checked): string[] {
  return checked.state === 'live' ? [] : [`${name} is ${checked.state}, not live: ${shown(checked.issues)}`];
}
export function notRefused(name: string, checked: Checked, code: string, namingOneOf: string[]): string[] {
  const named = checked.issues.some(({ fix: _fix, ...issue }) => issue['code'] === code && namingOneOf.some((word) => JSON.stringify(issue).includes(word)));
  return [
    ...(checked.state === 'refused' ? [] : [`the check leaves ${name} ${checked.state}`]),
    ...(named ? [] : [`no ${code} issue of ${name} names ${namingOneOf.join(' or ')}: ${shown(checked.issues)}`]),
  ];
}

export const AOV_FIELDS = ['base_color', 'roughness', 'normal', 'slab_mask'] as const;
export type AovField = (typeof AOV_FIELDS)[number];
export const LANES: Record<AovField, number> = { base_color: 3, roughness: 1, normal: 3, slab_mask: 4 };
export type Pixels = (pixel: number) => number[];
export interface Drawn { aov: Record<AovField, Pixels>; hashes: Record<string, string> }
export const RENDERERS = ['raster', 'final'] as const;
export type Renderer = (typeof RENDERERS)[number];

function drawnOf(out: string, reply: JsonObject, size: Size, what: string): Drawn {
  const frame = objs(answered(reply, what)['frames'], `${what}: frames`)[0]!;
  const aov = obj(frame['aov'], `${what}: the aov target`);
  const hashes = Object.fromEntries([['pixel_hash', frame['pixel_hash']], ['linear', frame['linear']], ...AOV_FIELDS.map((field) => [field, aov[field]])]) as Record<string, string>;
  for (const [name, hash] of Object.entries(hashes)) expect(hash, `${what}: ${name} is a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const read = (field: AovField): Pixels => {
    const file = readFileSync(join(out, `${hashes[field]!}.f32`));
    expect(createHash('sha256').update(file).digest('hex'), `${what}: ${field}'s file hashes to its name`).toBe(hashes[field]);
    expect(file.length, `${what}: ${field} holds ${size[0]} × ${size[1]} RGBA f32 pixels`).toBe(size[0] * size[1] * 16);
    return (pixel) => Array.from({ length: LANES[field] }, (_, lane) => file.readFloatLE(pixel * 16 + lane * 4));
  };
  return { aov: { base_color: read('base_color'), roughness: read('roughness'), normal: read('normal'), slab_mask: read('slab_mask') }, hashes };
}
export function drawInRasterAndFinal(bin: string, out: string, doc: JsonObject, samples: number, planted?: Planted): Record<Renderer, Drawn> {
  if (process.platform !== 'darwin') expect.fail(`BLOCKED: these pixels are drawn on macOS's Metal device, and this is ${process.platform}; this is not a pass`);
  const size = doc['size'] as Size;
  const raster: JsonObject = {
    call: 'view3d', class: 'export', doc: writeJson(out, String(doc['id']), doc), look: LOOK, size, fps: 30, from: 0, frames: 1, capture: 'every', targets: ['final', 'linear', 'aov'], receipt: true,
  };
  const final: JsonObject = { ...raster, export: { frames: 'path_traced', path: { samples } } };
  const verdicts = writeJson(out, 'verdicts', { hardware: 'yes', emulated: 'no' });
  const replies = runCalls(bin, out, [{ call: 'adapter' }, raster, final], ['--ray-verdicts', verdicts], planted);
  const granted = replies[0]!['granted'];
  if (!Array.isArray(granted) || !granted.includes('ray_query')) expect.fail(`BLOCKED: this Mac's adapter grants no ray queries (${shown(granted)}), so no final is traced here; this is not a pass`);
  return { raster: drawnOf(out, replies[1]!, size, 'the raster frame'), final: drawnOf(out, replies[2]!, size, 'the path-traced final') };
}
