import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, expect } from 'vitest';
import { type Light, type Point, type Size } from './shape.ts';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
export type Planted = 'lens_blooms_flat_view';

export const TIMEOUT = 7_200_000;
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target');
const RUSTUP = '/opt/homebrew/opt/rustup/bin';
const BUILD_WAIT_MINUTES = '60';

const tilde = (text: string): string => text.split(homedir()).join('~').split(tmpdir()).join('<tmp>');
const shown = (v: unknown): string => tilde((JSON.stringify(v) ?? String(v)).slice(0, 1500));
function objs(v: JsonValue | undefined, what: string): JsonObject[] {
  expect(Array.isArray(v) && v.every((x) => typeof x === 'object' && x !== null && !Array.isArray(x)), `${what} is a list of objects: ${shown(v)}`).toBe(true);
  return v as JsonObject[];
}
function envWithoutGit(): NodeJS.ProcessEnv {
  const kept = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  return {
    ...kept, CARGO_TARGET_DIR: TARGET, CARGO_INCREMENTAL: kept['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: kept['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    DEEP_LEASE_WAIT: kept['DEEP_LEASE_WAIT'] ?? BUILD_WAIT_MINUTES, ...(existsSync(RUSTUP) ? { PATH: `${RUSTUP}:${kept['PATH'] ?? ''}` } : {}),
  };
}
function buildWithTestSeam(): string {
  const args = ['cargo', 'build', '--locked', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu', '--features', 'test-seam'];
  const run = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: envWithoutGit() });
  if (run.status === 0) return '';
  const said = tilde(`${run.error?.message ?? ''}\n${run.stdout ?? ''}\n${run.stderr ?? ''}`).slice(-4000);
  return `${/no grant/i.test(said) ? 'INCONCLUSIVE: the build got no grant' : 'the build failed'}: ${said}`;
}
export function useGpu(): () => string {
  let dir = ''; let error = 'the build did not run';
  beforeAll(() => {
    if (process.platform !== 'darwin') { error = `BLOCKED: these pixels are drawn on macOS's Metal device, and this is ${process.platform}; this is not a pass`; return; }
    dir = mkdtempSync(join(tmpdir(), 'deep-2757-bin-'));
    error = buildWithTestSeam();
    if (error === '') copyFileSync(join(TARGET, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, TIMEOUT);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => { expect(error, 'deep-gpu builds with the test seam').toBe(''); return join(dir, 'deep-gpu'); };
}
export function useDir(): () => string {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-2757-')); });
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return () => dir;
}

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const lookWithBloom = (bloom: JsonValue): JsonObject => ({
  id: 'look-2757-lamp', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #2757 acceptance look: no tone map, an exposure of scale 1.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom, ground_3d: { kind: 'none' },
  status: STATUS, status_treatment: { core_min_px: 4, glyph: GLYPHS }, min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
});
const BLOOM_OF_FOUR_LEVELS: JsonObject = { intensity: 1, radius: 0.6, threshold: 0 };

const SIZE: Size = [1920, 1080];
const FOV = 96;
const OFF_AXIS = Math.PI / 4;
const SPOKE = (25 * Math.PI) / 180;
const DISTANCE = 10;
const ISSUE_RADIUS_AT_45_DEGREES = 893.1;
export const LAMP_IN_THE_FRAME: Point = [
  SIZE[0] / 2 + ISSUE_RADIUS_AT_45_DEGREES * Math.cos(SPOKE), SIZE[1] / 2 - ISSUE_RADIUS_AT_45_DEGREES * Math.sin(SPOKE),
];
export function lampDoc(lens: JsonObject): JsonObject {
  const out = DISTANCE * Math.sin(OFF_AXIS);
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 0], target: [0, 0, -1], fov: FOV, near: 0.05, far: 100, ...lens } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    glow: { kind: 'material@1', params: { base_color: [0, 0, 0, 1], specular_level: 0, emission: [1, 1, 1, 1], emission_strength: 1000 } },
    lamp: { kind: 'ball@1', params: { radius: 0.012, segments: 32 }, at: { pos: [out * Math.cos(SPOKE), out * Math.sin(SPOKE), -DISTANCE * Math.cos(OFF_AXIS)] }, material: 'glow' },
  };
  return {
    format: 1, id: 'lamp', profile: 'scene', title: 'lamp', description: 'A #2757 acceptance fixture: one point light 45° off the axis.', size: SIZE, camera: 'cam', seed: 2757,
    transport: { span: '1s' }, requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-2757', title: 'main', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${k}`, layer: 'main', ...item }])),
  };
}

export function scenarioOf(out: string, doc: string): JsonObject {
  const draw = (bloom: JsonValue): JsonObject => ({
    call: 'view3d', class: 'export', doc, look: lookWithBloom(bloom), size: SIZE, fps: 30, from: 0, frames: 1, capture: 'every', targets: ['pre_tone'], receipt: true,
  });
  return { out, calls: [draw(BLOOM_OF_FOUR_LEVELS), draw('none')] };
}
export interface Drawn { lamp: Light; bloom: Light; passesBloomAdds: string[] }
export function drawnFrom(out: string, stdout: string): Drawn {
  const answer = JSON.parse(stdout) as JsonObject;
  expect(answer['ok'], `the run answered: ${shown(answer)}`).toBe(true);
  const replies = objs(answer['replies'], 'replies');
  expect(replies.length, 'one reply per frame drawn').toBe(2);
  const [bloomed, plain] = replies.map((reply, k) => {
    const what = k === 0 ? 'the frame with bloom' : 'the frame without bloom';
    expect(reply['code'], `${what} was drawn, not refused: ${shown(reply)}`).toBeUndefined();
    const hash = objs(reply['frames'], `${what}: frames`)[0]!['pre_tone'];
    expect(hash, `${what}: pre_tone is named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
    const file = readFileSync(join(out, `${String(hash)}.f32`));
    expect(createHash('sha256').update(file).digest('hex'), `${what}: the pre_tone file hashes to its name`).toBe(hash);
    expect(file.length, `${what}: pre_tone holds ${SIZE[0]} × ${SIZE[1]} RGBA f32 pixels`).toBe(SIZE[0] * SIZE[1] * 16);
    const light = Float64Array.from({ length: SIZE[0] * SIZE[1] }, (_, i) => file.readFloatLE(i * 16) + file.readFloatLE(i * 16 + 4) + file.readFloatLE(i * 16 + 8));
    return { light, passes: objs(reply['passes'], `${what}: passes`).map((pass) => String(pass['name'])) };
  }) as [{ light: Float64Array; passes: string[] }, { light: Float64Array; passes: string[] }];
  return {
    lamp: { size: SIZE, at: plain.light }, bloom: { size: SIZE, at: bloomed.light.map((v, i) => v - plain.light[i]!) },
    passesBloomAdds: bloomed.passes.filter((name) => !plain.passes.includes(name)),
  };
}
export function drawLampThroughStereographicLens(bin: string, out: string, planted?: Planted): Drawn {
  const doc = join(out, 'lamp.json');
  writeFileSync(doc, JSON.stringify(lampDoc({ lens: { mapping: 'stereographic' } })));
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(scenarioOf(out, doc))}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL', env: envWithoutGit() });
  expect(run.status, `deep-gpu ${args.join(' ')} exited 0 (${run.signal ?? run.error?.message ?? 'no signal'}); it wrote ${tilde((run.stdout ?? '').slice(0, 1500))} and ${tilde((run.stderr ?? '').slice(-3000))}`).toBe(0);
  return drawnFrom(out, run.stdout);
}
