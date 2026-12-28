import { spawnSync } from 'node:child_process';
import { expect } from 'vitest';
import {
  CHANNELS, DARK_SKY, REPO, arr, box, cameraOf, channelsWithin, framesOf, isObject, linearOf, luxAt, matte, obj, penumbraWidth, rad, sessionDoc, shown, str, sun,
  type JsonObject, type JsonValue, type Pinhole, type Rgba, type V3, type ViewFrame,
} from '../448/helpers.ts';

export const AC = {
  1: 'AC1 #5530.b4408776',
  2: 'AC2 #5530.67e836f9',
  3: 'AC3 #5530.efa40e14',
} as const;

export type Planted = 'shadow_binds_first_sun' | 'notice_swaps_shadow_ids';
type SunId = 'sun_a' | 'sun_b';
type Lux = Record<SunId, number>;

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const run = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const timedOut = run.error !== undefined && (run.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  if (run.error && !timedOut) throw Error(`${name}: ${run.error.message}`);
  const stdout = run.stdout ?? '';
  expect(timedOut, `${name} finished within its timeout`).toBe(false);
  expect(run.status, `${name} exited 0 (${run.signal ?? 'no signal'}); stdout: ${stdout.slice(0, 1500)}; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '').map((l) => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(lines[0], `${name}: the answer`);
  expect(answer['ok'], `${name} refused the scenario: ${shown(answer)}`).toBe(true);
  const replies = arr(answer['replies'], 'replies').map((r, i) => obj(r, `replies[${i}]`));
  expect(replies.length, 'one reply per call').toBe(calls.length);
  return replies;
}

export const CAM: Pinhole = { position: [0, 2.6, 2.6], target: [0, 0, 0], fov: 40, size: [960, 600] };
const ELEVATION = 45;
const TINT: Record<SunId, V3> = { sun_a: [1, 0.35, 0.2], sun_b: [0.2, 0.35, 1] };
const ANGLE: Record<SunId, number> = { sun_a: 0.5, sun_b: 5 };
const ROT: Record<SunId, V3> = { sun_a: [-ELEVATION, -90, 0], sun_b: [-ELEVATION, 90, 0] };
export const FIRST: Lux = { sun_a: 100, sun_b: 400 };
export const EXCHANGED: Lux = { sun_a: 400, sun_b: 100 };
export const BOTH: SunId[] = ['sun_a', 'sun_b'];
const LIGHT_POLICY: JsonObject = { soft: { method: 'pcss', blocker_taps: 16, filter_taps: 32, max_penumbra: 32 }, contact: 'none' };
const other = (id: SunId): SunId => (id === 'sun_a' ? 'sun_b' : 'sun_a');

export interface Suns { first: SunId; lux: Lux; casting: SunId[] }
export const lxText = (s: Suns): string => `${s.first} first, sun_a at ${s.lux.sun_a} lx and sun_b at ${s.lux.sun_b} lx${s.casting.length === 1 ? `, only ${s.casting[0]} casting` : ''}`;

export function postDoc(id: string, s: Suns, extra: JsonObject = {}): JsonObject {
  const lamp = (k: SunId): JsonObject =>
    sun(s.lux[k], ROT[k], { color: [...TINT[k]], angle: ANGLE[k], shadow: s.casting.includes(k), priority: 0, cascades: 1, shadow_far: 6 });
  return sessionDoc(id, CAM.size, {
    cam: cameraOf(CAM), sky: DARK_SKY, white: matte(1),
    plane: box([8, 0.2, 8], [0, -0.1, 0], { material: 'white' }),
    post: box([0.25, 1, 0.25], [0, 0.5, 0], { material: 'white' }),
    [s.first]: lamp(s.first),
    [other(s.first)]: lamp(other(s.first)),
  }, { light_policy: LIGHT_POLICY, ...extra });
}

function directLux(lux: Lux, lighting: SunId[]): V3 {
  return [0, 1, 2].map((c) => lighting.reduce((sum, k) => sum + lux[k] * TINT[k][c]!, 0) * Math.sin(rad(ELEVATION))) as V3;
}

export function frameOf(reply: JsonObject, n: number, what: string): ViewFrame {
  const f = framesOf(reply, what).find((x) => x.frame === n);
  if (!f) blocked(`${what}: frame ${n} wasn't drawn, so there is no receiver or report to read`);
  return f;
}
export function receiverOf(out: string, f: ViewFrame, what: string): Rgba {
  if (!f.linear) blocked(`${what}: frame ${f.frame} wrote no linear target, so there is no receiver to read`);
  return linearOf(out, f, CAM.size, what);
}

interface Budget { lights: string[]; shadows: string[] }
export function budgetNotices(f: ViewFrame, what: string): Budget[] {
  return arr(f.raw['notices'] ?? [], `${what}: frame ${f.frame}'s notices`)
    .filter((n) => isObject(n) && n['code'] === 'lights_over_budget')
    .map((n, i) => {
      const row = obj(n, `${what}: frame ${f.frame}'s lights_over_budget notice ${i}`);
      const names = (k: string): string[] => arr(row[k], `${what}: lights_over_budget.${k}`).map((v, j) => str(v, `${what}: lights_over_budget.${k}[${j}]`));
      return { lights: names('lights'), shadows: names('shadows') };
    });
}

export function droppedFailures(f: ViewFrame, loser: SunId, what: string): string[] {
  const notices = budgetNotices(f, what);
  if (notices.length === 0) blocked(`${what}: frame ${f.frame} carries no lights_over_budget notice, where ${loser}'s dropped shadow is due`);
  const failures: string[] = [];
  if (notices.length > 1) failures.push(`${what}: frame ${f.frame} carries ${notices.length} lights_over_budget notices, not one: ${JSON.stringify(notices)}`);
  const n = notices[0]!;
  if (JSON.stringify(n.shadows) !== JSON.stringify([loser])) failures.push(`${what}: the lights_over_budget notice names ${JSON.stringify(n.shadows)} as losing its shadow, not ["${loser}"]`);
  if (n.lights.length > 0) failures.push(`${what}: the lights_over_budget notice leaves out ${JSON.stringify(n.lights)}, where both suns are shaded`);
  return failures;
}

const CORE_X = 0.6;
const LIT_Z = 0.7;
const TOL = 0.02;
const SIDES: readonly (readonly [string, number])[] = [['+x', 1], ['-x', -1]];
const lum = (c: V3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function ownsFailures(img: Rgba, s: Suns, owner: SunId, what: string): string[] {
  const lit = other(owner);
  const cores = SIDES.map(([side, sign]) => ({ side, got: luxAt(img, CAM, [sign * CORE_X, 0, 0], 1) })).sort((p, q) => lum(p.got) - lum(q.got));
  const [dark, bright] = [cores[0]!, cores[1]!];
  return [
    ...channelsWithin(dark.got, directLux(s.lux, [lit]), TOL, `${what}: ${owner} owns the one shadow, so the darker core beside the post, on its ${dark.side} side, reads ${lit}'s light alone`),
    ...channelsWithin(bright.got, directLux(s.lux, BOTH), TOL, `${what}: ${lit} casts no shadow, so the core on the post's ${bright.side} side reads both suns`),
    ...SIDES.flatMap(([side, sign]) => channelsWithin(luxAt(img, CAM, [sign * CORE_X, 0, LIT_Z], 1), directLux(s.lux, BOTH), TOL, `${what}: the unoccluded plane on the post's ${side} side reads both suns`)),
  ];
}

interface Shadow { side: string; channel: number; width: number }
const EDGE_ZS: number[] = Array.from({ length: 161 }, (_, i) => i * 0.0025);
export function shadowsOf(img: Rgba): Shadow[] {
  return SIDES.flatMap(([side, sign]) => {
    const lit = luxAt(img, CAM, [sign * CORE_X, 0, LIT_Z], 1);
    const core = luxAt(img, CAM, [sign * CORE_X, 0, 0], 1);
    const loss = core.map((v, c) => 1 - v / lit[c]!);
    const channel = loss.indexOf(Math.max(...loss));
    if (loss[channel]! < 0.25) return [];
    const visibility = EDGE_ZS.map((z) => luxAt(img, CAM, [sign * CORE_X, 0, z], 1)[channel]! / lit[channel]!);
    return [{ side, channel, width: penumbraWidth(EDGE_ZS, visibility).width }];
  });
}

const sidesText = (list: Shadow[]): string => (list.length === 0 ? 'neither side' : list.length === 2 ? 'both sides' : `the ${list[0]!.side} side`);
const mm = (m: number): string => `${(m * 1000).toFixed(1)} mm`;
const widthTolerance = (width: number): number => Math.max(0.25 * width, 0.005);

export function againstControl(got: Shadow[], want: Shadow[], what: string): string[] {
  if (got.length !== 1 || want.length !== 1 || got[0]!.side !== want[0]!.side) {
    return [`${what}: the side of the post: its shadow lies on ${sidesText(got)}, the control's on ${sidesText(want)}`];
  }
  const [g, w] = [got[0]!, want[0]!];
  const failures: string[] = [];
  if (g.channel !== w.channel) failures.push(`${what}: the attenuated color channel: ${CHANNELS[g.channel]} loses most in the shadow, ${CHANNELS[w.channel]} in the control's`);
  if (Math.abs(g.width - w.width) > widthTolerance(w.width)) failures.push(`${what}: the shadow edge width: ${mm(g.width)}, the control's ${mm(w.width)}, not within ${mm(widthTolerance(w.width))}`);
  return failures;
}

export function controlsDifferFailures(a: Shadow[], b: Shadow[], what: string): string[] {
  if (a.length !== 1 || b.length !== 1) return [`${what}: each control shows one shadow, on one side of the post; they show it on ${sidesText(a)} and ${sidesText(b)}`];
  const [p, q] = [a[0]!, b[0]!];
  const failures: string[] = [];
  if (p.side === q.side) failures.push(`${what}: both controls' shadows lie on the post's ${p.side} side, so the side can't tell their winners apart`);
  if (p.channel === q.channel) failures.push(`${what}: both controls attenuate ${CHANNELS[p.channel]} most, so the channel can't tell their winners apart`);
  if (Math.abs(p.width - q.width) <= Math.max(widthTolerance(p.width), widthTolerance(q.width))) failures.push(`${what}: the controls' edge widths, ${mm(p.width)} and ${mm(q.width)}, agree within the tolerance, so the width can't tell their winners apart`);
  return failures;
}
