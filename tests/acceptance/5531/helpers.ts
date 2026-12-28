import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';
import {
  DARK_SKY, answered, arr, box, channel, decodePng, isObject, obj, ortho, orthoProject, px, readNamed, sessionDoc, shown, unlit,
  type Image, type JsonObject, type JsonValue, type Rgb, type V3,
} from '../419/helpers.ts';

export { blur, failsNaming, look, none, requireMetal, useDir, writeJson, type JsonObject, type V3 } from '../419/helpers.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');

export const AC = {
  1: 'AC1 #5531.a58f20b2',
  2: 'AC2 #5531.2501dee0',
  3: 'AC3 #5531.e4945ad0',
} as const;

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

const BUILD = ['cargo', 'build', '--locked', '--bin', 'deep-gpu'];
function buildGpu(): string {
  const env = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...BUILD], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env });
  if (run.error) return `sh scripts/lease could not start: ${run.error.message}`;
  if (run.status !== 0) return `sh scripts/lease ${BUILD.join(' ')} failed:\n${`${run.stdout ?? ''}\n${run.stderr ?? ''}`.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000)}`;
  return '';
}
export function useGpu(): () => string {
  let dir = '';
  let error = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-5531-bin-'));
    error = buildGpu();
    if (error === '') copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-gpu'), join(dir, 'deep-gpu'));
  }, 3_600_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  return () => {
    expect(error, `deep-gpu builds: sh scripts/lease ${BUILD.join(' ')}`).toBe('');
    return join(dir, 'deep-gpu');
  };
}

export type Planted = 'shutter_samples_outgoing_camera' | 'velocity_open_outgoing_camera' | 'shutter_zeroes_motion';

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.error?.message, `${name} runs and finishes within its timeout`).toBeUndefined();
  expect(run.status, `${name} exits 0; stdout: ${(run.stdout ?? '').slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one answer line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} accepts the calls: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((r, i) => obj(r, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export const SIZE: [number, number] = [320, 180];
export const FPS = 24;
export const CUT = 24;
const VIEW_WIDTH = 16;
export const A_AIM: V3 = [-3, 0, 0];
export const B_AIM: V3 = [3, 0, 0];
export const A_MOVED_AIM: V3 = [-4, 1, 0];
const RED_PANEL_X = -8.5;
const BLUE_PANEL_X = 8.5;
const PANEL_HALF: [number, number] = [2, 3];
const MARKER_HALF: [number, number] = [0.5, 0.5];

function items(): Record<string, JsonObject> {
  return {
    cam: ortho([0, 0, 0], VIEW_WIDTH), sky: DARK_SKY,
    red: unlit([1, 0, 0]), blue: unlit([0, 0, 1]), white: unlit([1, 1, 1]),
    red_panel: box([2 * PANEL_HALF[0], 2 * PANEL_HALF[1], 0.2], [RED_PANEL_X, 0, -1], { material: 'red' }),
    blue_panel: box([2 * PANEL_HALF[0], 2 * PANEL_HALF[1], 0.2], [BLUE_PANEL_X, 0, -1], { material: 'blue' }),
    marker: box([2 * MARKER_HALF[0], 2 * MARKER_HALF[1], 0.2], [0, 0, 0], { material: 'white' }),
  };
}
const hold = (start: number, end: number, target: V3, extra: JsonObject = {}): JsonObject =>
  ({ start: `${start}s`, end: `${end}s`, camera: 'cam', move: 'hold', target, ...extra });
function film(id: string, shots: JsonObject, channels?: JsonObject): JsonObject {
  return sessionDoc(id, SIZE, items(), { transport: { span: '2s', frame_rate: FPS }, shots, ...(channels ? { channels } : {}) });
}

export const cutDoc = (aAim: V3 = A_AIM): JsonObject => film('cut-5531', { a: hold(0, 1, aAim), b: hold(1, 2, B_AIM, { join: 'cut' }) });
export const heldDoc = (): JsonObject => film('held-5531', { a: hold(0, 0.5, A_AIM), b: hold(0.5, 2, B_AIM, { join: 'cut' }) });
export const glideDoc = (): JsonObject =>
  film('glide-5531', { a: hold(0, 1, A_AIM), b: hold(1, 2, B_AIM, { join: { glide: { span: '0.25s' } }, ease: 'linear' }) });
export const controlDoc = (): JsonObject =>
  film('control-5531', { only: hold(0, 2, B_AIM) }, { slide: channel('items/marker/at/pos/0', [[0, -24], [2, 24]]) });

export const WAYS: Record<'seek' | 'playback' | 'export', JsonObject> = {
  seek: { from: CUT, frames: 1 },
  playback: { from: 0, frames: CUT + 1 },
  export: { class: 'export', from: 0, frames: CUT + 1 },
};
export function view3d(doc: string, look: JsonObject, way: JsonObject, capture: number[] = [CUT]): JsonObject {
  return { call: 'view3d', doc, look, size: SIZE, fps: FPS, ...way, capture, targets: ['final', 'velocity'] };
}

export function frameAt(reply: JsonObject, n: number, what: string): JsonObject {
  answered(reply, what);
  const frames = Array.isArray(reply['frames']) ? reply['frames'] : [];
  const f = frames.find((x) => isObject(x) && x['frame'] === n);
  if (!isObject(f)) blocked(`${what}: frame ${n} is missing from view3d's reply`);
  return f;
}
function targetName(f: JsonObject, key: string, what: string): string {
  const name = f[key];
  if (typeof name !== 'string') blocked(`${what}: frame ${String(f['frame'])} has no ${key} target`);
  return name;
}
export interface Final { what: string; hash: string; image: Image }
export function finalOf(out: string, f: JsonObject, what: string): Final {
  const hash = targetName(f, 'final', what);
  return { what, hash, image: decodePng(readNamed(out, hash, 'png', `${what}: the final target`)) };
}
export interface Velocity { what: string; hash: string; at: (x: number, y: number) => [number, number] }
export function velocityOf(out: string, f: JsonObject, what: string): Velocity {
  const hash = targetName(f, 'velocity', what);
  const bytes = readNamed(out, hash, 'f32', `${what}: the velocity target`);
  expect(bytes.length, `${what}: the velocity target holds two f32 for each of ${SIZE[0]} × ${SIZE[1]} pixels`).toBe(SIZE[0] * SIZE[1] * 8);
  return { what, hash, at: (x, y) => [bytes.readFloatLE(8 * (y * SIZE[0] + x)), bytes.readFloatLE(8 * (y * SIZE[0] + x) + 4)] };
}

interface Rect { x0: number; y0: number; x1: number; y1: number }
function insetRect(aim: V3, center: [number, number], half: [number, number], by: number): Rect {
  const [x0, y0] = orthoProject(aim, VIEW_WIDTH, SIZE, [center[0] - half[0], center[1] + half[1]]);
  const [x1, y1] = orthoProject(aim, VIEW_WIDTH, SIZE, [center[0] + half[0], center[1] - half[1]]);
  return { x0: Math.round(x0) + by, y0: Math.round(y0) + by, x1: Math.round(x1) - by, y1: Math.round(y1) - by };
}
function pixels(r: Rect): [number, number][] {
  const all: [number, number][] = [];
  for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) all.push([x, y]);
  return all;
}
export const markerInterior = (aim: V3): [number, number][] => pixels(insetRect(aim, [0, 0], MARKER_HALF, 2));

const isRed = ([r, g, b]: Rgb): boolean => r >= 250 && g <= 5 && b <= 5;
const isBlue = ([r, g, b]: Rgb): boolean => b >= 250 && r <= 5 && g <= 5;
const isWhite = (c: Rgb): boolean => Math.min(...c) >= 250;
const reddish = ([r, g, b]: Rgb): boolean => r >= 16 && 4 * g <= r && 4 * b <= r;

export function outgoingPanelProblems(f: Final): string[] {
  const red = pixels({ x0: 0, y0: 0, x1: SIZE[0], y1: SIZE[1] }).filter(([x, y]) => reddish(px(f.image, x, y)));
  return red.length ? [`${f.what}: ${red.length} px of the outgoing red panel survive, the first at (${red[0]![0]}, ${red[0]![1]}) reading ${JSON.stringify(px(f.image, ...red[0]!))}`] : [];
}
export function viewProblems(f: Final, view: 'A' | 'B'): string[] {
  const [aim, panelX, color, is] = view === 'A' ? [A_AIM, RED_PANEL_X, 'red', isRed] as const : [B_AIM, BLUE_PANEL_X, 'blue', isBlue] as const;
  const failures: string[] = [];
  const offPanel = pixels(insetRect(aim, [panelX, 0], PANEL_HALF, 4)).filter(([x, y]) => !is(px(f.image, x, y)));
  if (offPanel.length) failures.push(`${f.what}: ${offPanel.length} px inside ${view}'s ${color} panel aren't ${color}, the first at (${offPanel[0]![0]}, ${offPanel[0]![1]}) reading ${JSON.stringify(px(f.image, ...offPanel[0]!))}`);
  const offMarker = markerInterior(aim).filter(([x, y]) => !isWhite(px(f.image, x, y)));
  if (offMarker.length) failures.push(`${f.what}: ${offMarker.length} px inside the marker where ${view} sees it aren't white, the first at (${offMarker[0]![0]}, ${offMarker[0]![1]}) reading ${JSON.stringify(px(f.image, ...offMarker[0]!))}`);
  return view === 'B' ? [...failures, ...outgoingPanelProblems(f)] : failures;
}

export interface Reading { x: number; y: number; v: [number, number]; off: number }
export function worstOnMarker(v: Velocity, aim: V3, off: (d: [number, number]) => number): Reading {
  return markerInterior(aim).map(([x, y]): Reading => {
    const d = v.at(x, y);
    const o = off(d);
    return { x, y, v: d, off: Number.isNaN(o) ? Infinity : o };
  }).reduce((a, b) => (b.off > a.off ? b : a));
}
export const reads = (r: Reading): string => `(${r.v[0].toFixed(3)}, ${r.v[1].toFixed(3)}) px at (${r.x}, ${r.y})`;
