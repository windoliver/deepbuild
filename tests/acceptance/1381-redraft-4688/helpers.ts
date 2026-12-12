import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const HD: [number, number] = [1920, 1080];
export const FPS = 30;
export const FRAMES = 40;
export const SETTLE = 8;

export const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
export const shown = (value: JsonValue | undefined): string => JSON.stringify(value)?.slice(0, 1500) ?? 'undefined';

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const FONTS: JsonObject = {
  body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
};
const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };

export const LOOK: JsonObject = {
  id: 'sunset-1381-redraft', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #1381 redraft look: filmic, nothing else between the lit scene and the frame.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', white: '#ffffff' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' },
  themes: { light: {}, dark: {} }, fonts: FONTS,
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
};

export const PLATE_ID = 'ground';
export const TERRAIN: JsonObject = {
  height: '30 * sin(position.x * 0.02) * cos(position.z * 0.015) + 10 * sin((position.x + position.z) * 0.05)',
  size: [512, 512], spacing: 1, tile: 64, lod_levels: 6,
};
export const HORIZON: JsonObject = { azimuths: 16, size: 257 };

export function sunsetDoc(horizon: boolean): JsonObject {
  const id = horizon ? 'sunset-1381-horizon' : 'sunset-1381-no-horizon';
  const items: [string, JsonObject][] = [
    ['cam', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 200, 60], target: [0, 0, 0], fov: 60, near: 0.5, far: 2000 } }],
    ['sky', { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.1, 0.1, 0.1] } }],
    ['sun', { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true }, at: { rot: [-5, 30, 0] } }],
    ['turf', { kind: 'material@1', params: { base_color: [0.3, 0.42, 0.2, 1], roughness: 0.9, metallic: 0 } }],
    [PLATE_ID, { kind: 'plate@1', params: horizon ? { terrain: TERRAIN, horizon: HORIZON } : { terrain: TERRAIN }, material: 'turf' }],
  ];
  const withIds: JsonObject = {};
  items.forEach(([key, item], order) => {
    withIds[key] = { id: key, name: key, order: `a${String(order).padStart(4, '0')}`, layer: 'main', ...item };
  });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a ridged terrain plate at sunset, seen from above at 1080p.`, size: [...HD], camera: 'cam', seed: 1381,
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' },
    layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items: withIds,
  };
}

export function writeJson(dir: string, name: string, value: JsonValue): string {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}

export function sunsetCall(doc: string, extra: JsonObject = {}): JsonObject {
  return { call: 'view3d', doc, look: LOOK, size: [...HD], fps: FPS, frames: FRAMES, capture: [], targets: [], ...extra };
}

const targetDir = (): string => {
  const set = process.env['CARGO_TARGET_DIR'];
  return set ? resolve(REPO, set) : join(REPO, 'target');
};

export function releaseGpu(into: string): { bin: string; error: string } {
  const args = ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'];
  const pinned = join(homedir(), '.rustup', 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  const path = existsSync(pinned) ? `${process.env['PATH'] ?? ''}${delimiter}${pinned}` : process.env['PATH'];
  const built = spawnSync('cargo', args, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PATH: path, RUSTC_WRAPPER: '' },
    // deadline: a release build of deep-gpu that has not finished in 15 minutes leaves the lane no time to time it
    timeout: 900_000, killSignal: 'SIGKILL',
  });
  const bin = join(into, 'deep-gpu-release');
  if (built.error) return { bin, error: `cargo ${args.join(' ')} could not finish: ${built.error.message}` };
  if (built.status !== 0) return { bin, error: `cargo ${args.join(' ')} exited ${String(built.status)}:\n${(built.stderr ?? '').slice(-4000)}` };
  copyFileSync(join(targetDir(), 'release', 'deep-gpu'), bin);
  return { bin, error: '' };
}

export function drive(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(bin, ['run'], {
    cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    // deadline: one process draws at most 160 frames at 1080p; five minutes is far past any such run
    timeout: 300_000, killSignal: 'SIGKILL',
  });
  if (run.error) throw Error(`deep-gpu run: ${run.error.message}`);
  if (run.status !== 0) throw Error(`deep-gpu run exited ${String(run.status)} (${run.signal ?? 'no signal'}): ${(run.stderr ?? '').slice(-3000)}`);
  const lines = (run.stdout ?? '').split('\n').filter((line) => line !== '');
  const answer = JSON.parse(lines[0] ?? 'null') as JsonValue;
  const listed = isObject(answer) && answer['ok'] === true ? answer['replies'] : null;
  if (lines.length !== 1 || !Array.isArray(listed)) throw Error(`deep-gpu run answered ${shown(answer)}`);
  const replies = listed.filter((reply): reply is JsonObject => isObject(reply));
  if (replies.length !== calls.length) throw Error(`deep-gpu run gave ${replies.length} replies to ${calls.length} calls`);
  return replies;
}

export function framesOf(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] !== undefined) throw Error(`${what} was refused: ${shown(reply)}`);
  const frames = reply['frames'];
  if (!Array.isArray(frames) || frames.length === 0) throw Error(`${what} reported no frames: ${shown(reply)}`);
  return frames.filter((frame): frame is JsonObject => isObject(frame));
}

export function gpuMsOf(reply: JsonObject, what: string): number[] {
  const frames = framesOf(reply, what);
  if (frames.length !== FRAMES) throw Error(`${what} reported ${frames.length} frames, not ${FRAMES}`);
  return frames.slice(SETTLE).map((frame) => {
    const ms = frame['gpu_ms'];
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) throw Error(`${what}: frame ${shown(frame['frame'])} reports no gpu_ms: ${shown(ms)}`);
    return ms;
  });
}

export const bakedIn = (reply: JsonObject, what: string): number =>
  framesOf(reply, what).reduce((sum, frame) => {
    const baked = frame['horizons_baked'];
    return sum + (typeof baked === 'number' ? baked : 0);
  }, 0);

export interface Cost { cost: number; withMs: number; withoutMs: number }

export function horizonCost(bin: string, out: string, docs: { horizon: string; plain: string }): Cost {
  const timed = { timings: true };
  const replies = drive(bin, out, [
    sunsetCall(docs.horizon, timed), sunsetCall(docs.plain, timed), sunsetCall(docs.horizon, timed), sunsetCall(docs.plain, timed),
  ]);
  const [a, b, c, d] = replies as [JsonObject, JsonObject, JsonObject, JsonObject];
  const withMs = median([...gpuMsOf(a, 'the plate with its horizon'), ...gpuMsOf(c, 'the plate with its horizon, again')]);
  const withoutMs = median([...gpuMsOf(b, 'the plate without a horizon'), ...gpuMsOf(d, 'the plate without a horizon, again')]);
  return { cost: Math.max(0, withMs - withoutMs), withMs, withoutMs };
}
