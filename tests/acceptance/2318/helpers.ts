import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import {
  G, REPO, TIMEOUT, isObject, mergeBase, mergeBasePhysics, physicsBin, show, type JsonObject, type JsonValue,
} from '../191/helpers.ts';

export { TIMEOUT, named, prebuild, show, type JsonObject, type JsonValue } from '../191/helpers.ts';

export const AC = { 1: '#2318.2782b2be', 2: '#2318.0492d31e', 3: '#2318.9c762d7a', 4: '#2318.0fc340bf' } as const;

export type Planted = 'wrapper_keeps_rotation_as_written' | 'wrapper_sets_pose_outright' | 'reader_normalizes_rotation';
export const KEEPS_ROTATION: Planted = 'wrapper_keeps_rotation_as_written';
export const SETS_POSE: Planted = 'wrapper_sets_pose_outright';
export const NORMALIZES: Planted = 'reader_normalizes_rotation';

export const BASE_TIMEOUT = 4 * TIMEOUT;

export interface Asked { what: string; problem: string; replies: JsonObject[] }

function runOn(bin: string, args: string[], calls: JsonObject[], what: string): Asked {
  const run = spawnSync(bin, args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT - 300_000, killSignal: 'SIGKILL' });
  const code = (run.error as NodeJS.ErrnoException | undefined)?.code;
  const no = (problem: string): Asked => ({ what, problem, replies: [] });
  if (code === 'ETIMEDOUT') throw Error(`INCONCLUSIVE: ${what} didn't finish within ${(TIMEOUT - 300_000) / 60_000} minutes`);
  if (run.error && code !== 'EPIPE') throw Error(`BLOCKED: ${what} couldn't be run: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  if (run.status !== 0) return no(`${what} exits ${String(run.status)}, not 0; stdout: ${stdout.trim().slice(0, 600)}; stderr: ${(run.stderr ?? '').trim().slice(-600)}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== calls.length) return no(`${what} wrote ${lines.length} replies to ${calls.length} calls; stdout: ${stdout.slice(0, 600)}`);
  const replies: JsonObject[] = [];
  for (const [i, line] of lines.entries()) {
    let v: JsonValue;
    try { v = JSON.parse(line) as JsonValue; } catch { return no(`${what}: reply ${i} isn't JSON: ${line.slice(0, 300)}`); }
    if (!isObject(v)) return no(`${what}: reply ${i} isn't an object: ${line.slice(0, 300)}`);
    replies.push(v);
  }
  return { what, problem: '', replies };
}

export function ask(calls: JsonObject[], planted?: Planted): Asked {
  const args = planted ? ['--planted', planted] : [];
  return runOn(physicsBin('release'), args, calls, `deep-physics ${args.join(' ')}`.trim());
}

let baseDir = '';
let base: { sha: string; bin: string; problem: string } | undefined;
export function withBase(): void {
  afterAll(() => { if (baseDir) rmSync(baseDir, { recursive: true, force: true }); baseDir = ''; base = undefined; }, TIMEOUT);
}
function baseBin(): { sha: string; bin: string } {
  if (!base) {
    let sha = '';
    let problem = '';
    try { sha = mergeBase(); } catch (e) { problem = `git merge-base HEAD origin/main names no merge base: ${(e as Error).message.split('\n')[0] ?? ''}`; }
    let bin = '';
    if (sha !== '') {
      baseDir = mkdtempSync(join(tmpdir(), 'deep-2318-base-'));
      bin = join(baseDir, 'deep-physics-base');
      let error: string;
      try { error = mergeBasePhysics(sha, bin); } catch (e) { error = (e as Error).message; }
      if (error !== '') problem = `the merge base ${sha.slice(0, 12)} gives no release deep-physics: ${error.replace(/^BLOCKED: /, '')}`;
    }
    base = { sha, bin, problem };
  }
  if (base.problem !== '') throw Error(`BLOCKED: ${base.problem}`);
  return { sha: base.sha, bin: base.bin };
}
export function askBase(calls: JsonObject[]): Asked & { sha: string } {
  const { sha, bin } = baseBin();
  return { ...runOn(bin, [], calls, `the merge base's deep-physics (${sha.slice(0, 12)})`), sha };
}

export function storeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-2318-store-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export const RATE = 120;
export const STEPS = 6 * RATE;
export const RISE = 2 * RATE;
export const FLICKS = 705_600_000;
export const flicksAt = (k: number): number => (k * FLICKS) / RATE;

const kitWorld = (parts: JsonObject): JsonObject => ({
  kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -G, 0], mode: 'dynamic',
  capacity: { bodies: 32, shapes: 32, joints: 4, contacts: 128, particles: 0 },
  contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
  ...parts,
});
const uses = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];
function scene(title: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: an acceptance scene of issue #2318.`, size: [640, 360], camera: 'cam',
    transport: { span: '6s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } }, ...extra, items: withIds,
  };
}
const CAMERA: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 12, 24], target: [0, 0, 0], fov: 40 } };
const mark = (size: Vec3, pos: Vec3): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos } });

export const SPIN = 'spin';
export const DISC = 'disc';
export const BOX = 'box';
export const DISC_AT: Vec3 = [0, -0.1, 0];
export const POSE_PATH = 'items/disc/at';
export const ROT_PATH = 'items/disc/at/rot';
export const FROM_AXIS = 1;

export function discWorld(withBox: boolean): JsonObject {
  const bodies: JsonObject = { [DISC]: { kind: 'kinematic', shapes: uses('disc'), pose: { pos: DISC_AT }, follow: POSE_PATH } };
  if (withBox) bodies[BOX] = { kind: 'dynamic', shapes: uses('box'), pose: { pos: [FROM_AXIS, 0.25, 0] }, sleep: false, mass: 1 };
  return kitWorld({ shapes: { disc: { kind: 'cylinder', half_height: 0.1, radius: 3 }, box: { kind: 'box', half: [0.25, 0.25, 0.25] } }, bodies });
}

export interface RotKey { k: number; value: number[]; interp: 'linear' | 'hold' }
export function discScene(type: 'vec3' | 'quat', keys: RotKey[], withBox: boolean): JsonObject {
  const keyed: JsonObject = {};
  keys.forEach((key, i) => { keyed[`k${String(i).padStart(3, '0')}`] = { t: flicksAt(key.k), value: key.value, interp: key.interp }; });
  return scene('A kinematic disc that turns by its channel', { cam: CAMERA, disc: mark([6, 0.2, 6], DISC_AT) }, {
    channels: { turn: { target: ROT_PATH, type, keys: keyed } },
    worlds: { [SPIN]: discWorld(withBox) },
  });
}

export const turnAt = (k: number): number => (k <= RISE ? 22.5 * (k / RATE) ** 2 : 90 + (90 * (k - RISE)) / RATE);
export function turnKeys(endTurn = 450): RotKey[] {
  const keys: RotKey[] = [];
  for (let k = 0; k <= RISE; k += 1) keys.push({ k, value: [0, turnAt(k), 0], interp: 'linear' });
  keys.push({ k: STEPS, value: [0, endTurn, 0], interp: 'linear' });
  return keys;
}
export const editedTurnAt = (endTurn: number) => (k: number): number => (k <= RISE ? turnAt(k) : 90 + ((endTurn - 90) * (k - RISE)) / (STEPS - RISE));

export const turnScene = (withBox: boolean, endTurn = 450): JsonObject => discScene('vec3', turnKeys(endTurn), withBox);
export const turnBake = (withBox: boolean, extra: JsonObject = {}, endTurn = 450): JsonObject =>
  ({ call: 'bake', scene: turnScene(withBox, endTurn), world: SPIN, steps: STEPS, read: withBox ? [DISC, BOX] : [DISC], ...extra });
export const restoreCall = (checkpoint: JsonObject, steps: number): JsonObject =>
  ({ call: 'restore', scene: turnScene(false), world: SPIN, checkpoint, steps, read: [DISC] });

export const ZERO_AT = 30;
export const zeroScene = (): JsonObject => discScene('quat', [
  { k: 0, value: [0, 0, 0, 1], interp: 'hold' },
  { k: ZERO_AT, value: [0, 0, 0, 0], interp: 'hold' },
], false);
export const FLIP_AT = 60;
export const FLIP = 190;
export const flipScene = (): JsonObject => discScene('vec3', [
  { k: 0, value: [0, 0, 0], interp: 'hold' },
  { k: FLIP_AT, value: [0, FLIP, 0], interp: 'hold' },
], false);

export const RIDE = 'ride';
export const PLATFORM = 'platform';
export const platformAt = (k: number): number => (k <= RATE ? (k / RATE) ** 2 : 1 + (2 * (k - RATE)) / RATE);
export function platformScene(): JsonObject {
  const keys: JsonObject = {};
  const key = (k: number): void => { keys[`k${String(Object.keys(keys).length).padStart(3, '0')}`] = { t: flicksAt(k), value: [platformAt(k), -0.1, 0], interp: 'linear' }; };
  for (let k = 0; k <= RATE; k += 1) key(k);
  key(STEPS);
  const ride = kitWorld({
    shapes: { deck: { kind: 'box', half: [2, 0.1, 2] }, box: { kind: 'box', half: [0.25, 0.25, 0.25] } },
    bodies: {
      [PLATFORM]: { kind: 'kinematic', shapes: uses('deck'), pose: { pos: [0, -0.1, 0] }, follow: 'items/platform/at/pos' },
      [BOX]: { kind: 'dynamic', shapes: uses('box'), pose: { pos: [0, 0.25, 0] }, sleep: false, mass: 1 },
    },
  });
  return scene('A box on a platform that follows a position', { cam: CAMERA, platform: mark([4, 0.2, 4], [0, -0.1, 0]) }, {
    channels: { deck: { target: 'items/platform/at/pos', type: 'vec3', keys } },
    worlds: { [RIDE]: ride },
  });
}
export const platformBake = (): JsonObject => ({ call: 'bake', scene: platformScene(), world: RIDE, steps: STEPS, read: [BOX, PLATFORM] });

export interface State { pos: Vec3; rot: Quat }
const numbers = (v: JsonValue | undefined, n: number): number[] | null =>
  (Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? (v as number[]) : null);
export function refusalText(reply: JsonObject): string {
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return issues.length ? issues.map((i) => show(i)).join('; ').slice(0, 1500) : show(reply);
}
export function statesOf(reply: JsonObject, id: string, steps: number, what: string): State[] | string {
  if (reply['ok'] !== true) return `${id}: ${what} isn't baked: ${refusalText(reply)}`;
  const series = isObject(reply['bodies']) ? reply['bodies'][id] : undefined;
  if (!Array.isArray(series)) return `INCONCLUSIVE: ${id}: ${what}: the bake lists no states of it`;
  if (series.length !== steps + 1) return `INCONCLUSIVE: ${id}: ${what}: ${series.length} states, not the built one and one for each of ${steps} steps`;
  const out: State[] = [];
  for (const [k, v] of series.entries()) {
    const s = isObject(v) ? v : {};
    const [pos, rot] = [numbers(s['pos'], 3), numbers(s['rot'], 4)];
    if (!pos || !rot) return `INCONCLUSIVE: ${id}: ${what}: its state ${k} isn't {pos, rot}: ${show(v)}`;
    out.push({ pos: pos as Vec3, rot: rot as Quat });
  }
  return out;
}
export function hashesOf(reply: JsonObject, count: number, what: string): string[] | string {
  if (reply['ok'] !== true) return `${what} isn't baked: ${refusalText(reply)}`;
  const h = reply['step_hashes'];
  if (!Array.isArray(h) || h.length !== count || !h.every((x) => typeof x === 'string' && x !== '')) return `INCONCLUSIVE: ${what}: step_hashes isn't ${count} hashes: ${show(h).slice(0, 300)}`;
  return h as string[];
}

const rad = (deg: number): number => (deg * Math.PI) / 180;
export const aboutY = (deg: number): Quat => [0, Math.sin(rad(deg) / 2), 0, Math.cos(rad(deg) / 2)];
export function quatGap(a: readonly number[], b: readonly number[]): number {
  const same = Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));
  const opposite = Math.max(...a.map((x, i) => Math.abs(x + b[i]!)));
  return Math.min(same, opposite);
}
const ownX = (q: readonly number[]): Vec3 => {
  const [x, y, z, w] = [q[0]!, q[1]!, q[2]!, q[3]!];
  return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)];
};
const around = (p: readonly number[]): number => (Math.atan2(-p[2]!, p[0]!) * 180) / Math.PI;
export const headingOf = (q: readonly number[]): number => around(ownX(q));
export function turned(angles: readonly number[]): number {
  let sum = 0;
  for (let k = 1; k < angles.length; k += 1) {
    let d = angles[k]! - angles[k - 1]!;
    while (d > 180) d -= 360;
    while (d <= -180) d += 360;
    sum += d;
  }
  return sum;
}
const wrap = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;

export const ROT_WITHIN = 1e-5;
export const HEADING = 90;
export const HEADING_WITHIN = 0.01;
export const TOTAL = 450;

export interface FollowRead { failures: string[]; headings: number[]; total: number | null }
export function followRead(reply: JsonObject, channelAt: (k: number) => number, what: string): FollowRead {
  const disc = statesOf(reply, DISC, STEPS, what);
  if (typeof disc === 'string') return { failures: [disc], headings: [], total: null };
  const failures: string[] = [];
  const first = disc.findIndex((s, k) => !(quatGap(s.rot, aboutY(channelAt(k))) <= ROT_WITHIN));
  if (first >= 0) failures.push(`${DISC}: ${what}: its rotation after step ${first} is ${show(disc[first]!.rot)}, the channel's there is ${show(aboutY(channelAt(first)))} (${channelAt(first).toFixed(6)}° about +Y), not within ${ROT_WITHIN}; step ${first} is the first step it differs`);
  const headings = disc.map((s) => headingOf(s.rot));
  const total = turned(headings);
  const want = wrap(channelAt(STEPS));
  if (!(Math.abs(wrap(headings[STEPS]! - want)) <= HEADING_WITHIN)) failures.push(`${DISC}: ${what}: its heading at 6 s is ${headings[STEPS]!.toFixed(4)}°, not ${want.toFixed(2)}° within ${HEADING_WITHIN}°`);
  if (!(Math.abs(total - channelAt(STEPS)) <= HEADING_WITHIN)) failures.push(`${DISC}: ${what}: it has turned ${total.toFixed(4)}° in all over the 6 s, not ${channelAt(STEPS)}° within ${HEADING_WITHIN}°`);
  return { failures, headings, total };
}
export const shownHeadings = (r: FollowRead, channelAt: (k: number) => number): string =>
  [0, 1, 2, 3, 4, 5, 6].map((s) => `${s} s: disc ${r.headings[s * RATE]?.toFixed(4)}°, channel ${wrap(channelAt(s * RATE)).toFixed(4)}°`).join('; ');

export const NEAR_AXIS = 0.06;
export const AROUND_WITHIN = 2;
export interface CarryRead { failures: string[]; seconds: number[]; boxTurn: number | null; discTurn: number | null }
export function carryRead(reply: JsonObject, what: string): CarryRead {
  const none = (why: string): CarryRead => ({ failures: [why], seconds: [], boxTurn: null, discTurn: null });
  const box = statesOf(reply, BOX, STEPS, what);
  if (typeof box === 'string') return none(box);
  const disc = statesOf(reply, DISC, STEPS, what);
  if (typeof disc === 'string') return none(disc);
  const far = box.map((s) => Math.hypot(s.pos[0], s.pos[2]));
  const failures: string[] = [];
  const first = far.findIndex((d) => !(Math.abs(d - FROM_AXIS) <= NEAR_AXIS));
  if (first >= 0) failures.push(`${BOX}: ${what}: its centre is ${far[first]!.toFixed(4)} m from the axis after step ${first}, past ${NEAR_AXIS} m of ${FROM_AXIS} m`);
  const boxTurn = turned(box.map((s) => around(s.pos)));
  const discTurn = turned(disc.map((s) => headingOf(s.rot)));
  if (!(Math.abs(boxTurn - TOTAL) <= AROUND_WITHIN)) failures.push(`${BOX}: ${what}: it has gone ${boxTurn.toFixed(3)}° around the axis over the 6 s, not within ${AROUND_WITHIN}° of the disc's ${TOTAL}° (the disc turned ${discTurn.toFixed(3)}°)`);
  return { failures, seconds: [0, 1, 2, 3, 4, 5, 6].map((s) => far[s * RATE]!), boxTurn, discTurn };
}

export function seekFailures(baked: JsonObject, sought: JsonObject, from: number, to: number, what: string): string[] {
  const whole = hashesOf(baked, STEPS + 1, 'the straight bake');
  if (typeof whole === 'string') return [whole];
  const part = hashesOf(sought, to - from + 1, what);
  if (typeof part === 'string') return [part];
  const k = part.findIndex((h, i) => h !== whole[from + i]);
  return k < 0 ? [] : [`${DISC}: ${what}: the step hash after step ${from + k} is ${part[k]}, playing gives ${whole[from + k]}`];
}
export function checkpointBefore(baked: JsonObject, step: number): JsonObject | string {
  const cps = Array.isArray(baked['checkpoints']) ? baked['checkpoints'].filter(isObject) : [];
  const before = cps.filter((c) => typeof c['step'] === 'number' && (c['step'] as number) < step);
  if (!before.length) return `INCONCLUSIVE: the bake keeps no checkpoint before step ${step}: ${show(cps.map((c) => c['step']))}`;
  return before.reduce((a, b) => ((b['step'] as number) > (a['step'] as number) ? b : a));
}

export function zeroRefusalFailures(reply: JsonObject, what: string): string[] {
  if (reply['ok'] === true) return [`${DISC}: ${what}: the bake ran all its steps, so the rotation (0, 0, 0, 0) its pose gives at step ${ZERO_AT} wasn't refused`];
  const text = refusalText(reply);
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  const atStep = reply['step'] === ZERO_AT || issues.some((i) => i['step'] === ZERO_AT) || new RegExp(`\\bstep ${ZERO_AT}\\b`).test(text);
  const failures: string[] = [];
  if (!text.includes(DISC)) failures.push(`${DISC}: ${what}: the refusal doesn't name the body: ${text}`);
  if (!atStep) failures.push(`${DISC}: ${what}: the refusal doesn't name step ${ZERO_AT}: ${text}`);
  return failures;
}
export function checkErrors(reply: JsonObject, what: string): string[] {
  if (reply['ok'] !== true) return [`${what}: the check didn't run: ${show(reply)}`];
  const issues = Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : [];
  return issues.filter((i) => i['severity'] === 'error').map((i) => `${what}: the check refuses it before any step: ${show(i)}`);
}

export function speedCapFailures(reply: JsonObject, what: string): string[] {
  if (reply['ok'] !== true) return [`${DISC}: ${what} isn't baked: ${refusalText(reply)}`];
  const rows = Array.isArray(reply['occurrences']) ? reply['occurrences'].filter(isObject) : [];
  const capped = rows.some((r) => r['kind'] === 'fault' && (r['a'] === DISC || r['b'] === DISC)
    && Object.entries(r).some(([k, v]) => !['kind', 'a', 'b'].includes(k) && (v === 'speed_cap' || (isObject(v) && v['kind'] === 'speed_cap'))));
  if (capped) return [];
  const faults = rows.filter((r) => r['kind'] === 'fault').map((r) => show(r)).join('; ') || 'none';
  return [`${DISC}: ${what}: no fault {kind: speed_cap} names it (fault rows: ${faults})`];
}
