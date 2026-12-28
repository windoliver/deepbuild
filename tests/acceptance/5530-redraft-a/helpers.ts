import { expect } from 'vitest';
import {
  type JsonObject, type JsonValue, type Pinhole, type Rgba, type V3, box, cameraOf, isObject, matte, penumbraWidth, rad, readF32, runGpu, sessionDoc,
  sun, view3dCall, writeJson,
} from '../448/helpers.ts';
import { sceneLuxAt } from '../448-redraft/helpers.ts';

export { none, requireMetal, useDir, useGpu } from '../448/helpers.ts';

export const AC = { 1: 'AC1 #5530.b4408776', 2: 'AC2 #5530.67e836f9' } as const;

export const SIZE: [number, number] = [960, 600];
export const CAM: Pinhole = { position: [0, 6, 4], target: [0, 0, 0], fov: 40, size: SIZE };
export const ELEVATION = 45;
export const RHO = 0.8;
export const POST_HALF = 0.3;
export const PROBE_X = 1.8;
export const OPEN_Z = 1.2;
export const TOLERANCE = 0.05;
export const FRAMES = 3;

export type SunId = 'sun_a' | 'sun_b';
export interface SunSpec { id: SunId; lux: number; tint: V3; angle: number; side: -1 | 1; shadow: boolean }
const CHANNEL_NAMES = ['red', 'green', 'blue'] as const;

export const sunA = (lux: number, shadow = true): SunSpec => ({ id: 'sun_a', lux, tint: [1, 0.2, 0], angle: 0.5, side: -1, shadow });
export const sunB = (lux: number, shadow = true): SunSpec => ({ id: 'sun_b', lux, tint: [0, 0.2, 1], angle: 6, side: 1, shadow });

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

const sideName = (side: number): string => (side < 0 ? '−X' : '+X');
const fmt = (v: readonly number[]): string => `(${v.map((x) => x.toFixed(1)).join(', ')})`;

export function twoSunDoc(name: string, suns: readonly SunSpec[]): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: cameraOf(CAM),
    matte: matte(RHO),
    plane: box([8, 0.1, 8], [0, -0.05, 0], { material: 'matte' }),
    post: box([2 * POST_HALF, 2, 2 * POST_HALF], [0, 1, 0], { material: 'matte' }),
  };
  for (const s of suns) items[s.id] = sun(s.lux, [-ELEVATION, 90 * s.side, 0], { color: s.tint, angle: s.angle, shadow: s.shadow, priority: 0 });
  return sessionDoc(`two-suns-${name}`, SIZE, items, { light_policy: {} });
}

export interface Drawn { name: string; suns: readonly SunSpec[]; linear: Rgba; notices: JsonObject[][] }

export function drawAll(bin: string, out: string, cases: { name: string; suns: readonly SunSpec[] }[]): Drawn[] {
  const calls = cases.map((c) => view3dCall({ doc: writeJson(out, c.name, twoSunDoc(c.name, c.suns)), size: SIZE, frames: FRAMES, capture: [0], targets: ['linear'] }));
  let replies: JsonObject[];
  try { replies = runGpu(bin, out, calls); } catch (e) { return blocked(`deep-gpu drew no frames for ${cases.map((c) => c.name).join(', ')}: ${(e as Error).message.slice(0, 2000)}`); }
  return replies.map((reply, i) => {
    const name = cases[i]!.name;
    if (typeof reply['code'] === 'string') blocked(`${name}: view3d refused the scene with ${reply['code']}: ${JSON.stringify(reply).slice(0, 800)}`);
    const frames = Array.isArray(reply['frames']) ? reply['frames'].filter(isObject) : [];
    const notices: JsonObject[][] = [];
    for (let n = 0; n < FRAMES; n++) {
      const f = frames.find((x) => x['frame'] === n);
      if (!f) blocked(`${name}: frame ${n} is missing from the reply`);
      notices.push(Array.isArray(f['notices']) ? f['notices'].filter(isObject) : []);
    }
    const first = frames.find((x) => x['frame'] === 0)!;
    if (typeof first['linear'] !== 'string') blocked(`${name}: frame 0 wrote no linear target`);
    const linear = readF32(out, first['linear'], SIZE, `${name}: frame 0's linear target`);
    return { name, suns: cases[i]!.suns, linear, notices };
  });
}

export interface BudgetNotice { frame: number; lights: string[]; shadows: string[] }
const names = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
export function budgetNotices(d: Drawn): BudgetNotice[] {
  return d.notices.flatMap((list, frame) => list.filter((n) => n['code'] === 'lights_over_budget').map((n) => ({ frame, lights: names(n['lights']), shadows: names(n['shadows']) })));
}

export function reportFailures(d: Drawn, dropped: SunId): string[] {
  const all = budgetNotices(d);
  const first = all.filter((n) => n.frame === 0);
  if (first.length === 0) blocked(`${d.name}: frame 0 holds no lights_over_budget notice, where ${dropped} loses its shadow`);
  const failures: string[] = [];
  for (const n of first) {
    if (JSON.stringify(n.shadows) !== JSON.stringify([dropped])) failures.push(`${d.name}: frame 0's lights_over_budget names ${JSON.stringify(n.shadows)} as losing a shadow, not [${dropped}] alone`);
    if (n.lights.length > 0) failures.push(`${d.name}: frame 0's lights_over_budget leaves out lights ${JSON.stringify(n.lights)}, with two suns in a budget of 32`);
  }
  if (first.length > 1) failures.push(`${d.name}: frame 0 holds ${first.length} lights_over_budget notices`);
  return failures;
}

export function repeatFailures(d: Drawn): string[] {
  return budgetNotices(d).filter((n) => n.frame > 0)
    .map((n) => `${d.name}: frame ${n.frame} of the unchanged view repeats lights_over_budget ${JSON.stringify({ lights: n.lights, shadows: n.shadows })}`);
}

export function silentFailures(d: Drawn): string[] {
  return budgetNotices(d).filter((n) => n.lights.length > 0 || n.shadows.length > 0)
    .map((n) => `${d.name}: frame ${n.frame} reports lights_over_budget ${JSON.stringify({ lights: n.lights, shadows: n.shadows })}, where no light loses its shadow`);
}

const lit = (suns: readonly SunSpec[]): V3 => {
  const k = Math.sin(rad(ELEVATION));
  return [0, 1, 2].map((c) => suns.reduce((sum, s) => sum + s.lux * s.tint[c]! * k, 0)) as V3;
};
const shadePoint = (side: number): V3 => [side * PROBE_X, 0, 0];
const openPoint = (side: number): V3 => [side * PROBE_X, 0, OPEN_Z];
const ownChannel = (s: SunSpec): number => (s.tint[0] > 0 ? 0 : 2);

function mostAttenuated(read: V3, open: V3): string {
  const drop = [0, 1, 2].map((c) => 1 - read[c]! / Math.max(open[c]!, 1e-6));
  const c = drop.indexOf(Math.max(...drop));
  return `${CHANNEL_NAMES[c]} (down ${(drop[c]! * 100).toFixed(0)}%)`;
}

function channelsOff(read: V3, want: V3, scaleBy: V3): string | null {
  const off = [0, 1, 2].filter((c) => Math.abs(read[c]! - want[c]!) > TOLERANCE * scaleBy[c]!);
  return off.length === 0 ? null : off.map((c) => CHANNEL_NAMES[c]).join(', ');
}

export function edgeWidth(d: Drawn, owner: SunSpec): number {
  const side = -owner.side;
  const c = ownChannel(owner);
  const open = sceneLuxAt(d.linear, CAM, openPoint(side), RHO)[c]!;
  const zs: number[] = []; for (let z = 0; z <= 0.9 + 1e-9; z += 0.002) zs.push(z);
  const v = zs.map((z) => sceneLuxAt(d.linear, CAM, [side * PROBE_X, 0, z], RHO)[c]! / open);
  return penumbraWidth(zs, v).width;
}

export const predictedWidth = (s: SunSpec): number => 0.69 * ((PROBE_X - POST_HALF) / Math.cos(rad(ELEVATION))) * Math.tan(rad(s.angle));

export function shadowFailures(d: Drawn, ownerId: SunId): string[] {
  const owner = d.suns.find((s) => s.id === ownerId)!;
  const other = d.suns.find((s) => s.id !== ownerId)!;
  const both = lit(d.suns);
  const failures: string[] = [];
  for (const side of [-1, 1]) {
    const open = sceneLuxAt(d.linear, CAM, openPoint(side), RHO);
    const offOpen = channelsOff(open, both, both);
    if (offOpen) failures.push(`${d.name}: the unoccluded plane at ${sideName(side)} reads ${fmt(open)} lx, not both suns' ${fmt(both)} within ${TOLERANCE * 100}% (${offOpen})`);
    const shaded = side === -owner.side;
    const want = shaded ? lit([other]) : both;
    const read = sceneLuxAt(d.linear, CAM, shadePoint(side), RHO);
    const off = channelsOff(read, want, both);
    if (off) {
      failures.push(shaded
        ? `${d.name}: beside the post on the ${sideName(side)} side, away from ${owner.id}, the plane reads ${fmt(read)} lx, not ${other.id}'s light alone ${fmt(want)} (${off}); its most attenuated channel is ${mostAttenuated(read, open)}: ${owner.id}'s shadow isn't there`
        : `${d.name}: beside the post on the ${sideName(side)} side, away from ${other.id}, the plane reads ${fmt(read)} lx, not both suns' ${fmt(want)} (${off}); its most attenuated channel is ${mostAttenuated(read, open)}: ${other.id} casts a shadow it lost`);
    }
  }
  const width = edgeWidth(d, owner);
  const [mine, theirs] = [predictedWidth(owner), predictedWidth(other)];
  console.log(`${d.name}: ${owner.id}'s shadow edge is ${(width * 1000).toFixed(1)} mm wide; ${owner.id}'s ${owner.angle}° gives ${(mine * 1000).toFixed(1)} mm, ${other.id}'s ${other.angle}° ${(theirs * 1000).toFixed(1)} mm`);
  if (!(Math.abs(Math.log(width / mine)) < Math.abs(Math.log(width / theirs)))) {
    failures.push(`${d.name}: the shadow edge away from ${owner.id} is ${(width * 1000).toFixed(1)} mm wide (10% to 90%), nearer the ${(theirs * 1000).toFixed(1)} mm ${other.id}'s ${other.angle}° gives than the ${(mine * 1000).toFixed(1)} mm of ${owner.id}'s ${owner.angle}°`);
  }
  return failures;
}
