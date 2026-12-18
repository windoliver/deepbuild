import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, REPO, box, fmt, inconclusive, isObject, matte, median, none, rad, sessionDoc, shown, sun,
  type JsonObject, type JsonValue, type V3,
} from '../448/helpers.ts';

export const AC = { 1: 'AC1 #5530.b4408776', 2: 'AC2 #5530.67e836f9' } as const;

export type SunId = 'sun_a' | 'sun_b';
export type Lux = Record<SunId, number>;
export const SIZE: [number, number] = [400, 300];
export const PX_PER_M = 100;
export const ELEVATION = 45;
export const RHO = 0.5;
export const TOLERANCE = 0.05;
export const TINT: Record<SunId, V3> = { sun_a: [1, 0.5, 0.25], sun_b: [0.25, 0.5, 1] };
export const ANGLE: Record<SunId, number> = { sun_a: 0.5, sun_b: 2 };
const AIM: Record<SunId, V3> = { sun_a: [-ELEVATION, 90, 0], sun_b: [-ELEVATION, -90, 0] };
const OTHER: Record<SunId, SunId> = { sun_a: 'sun_b', sun_b: 'sun_a' };

export function blocked(reason: string): never {
  expect.fail(`BLOCKED: ${reason}; this is not a pass`);
}

export interface Duel { first: SunId; lux: Lux; casting: SunId[] }
export function duelDoc(id: string, d: Duel): JsonObject {
  const light = (s: SunId): JsonObject => sun(d.lux[s], AIM[s], { color: TINT[s], angle: ANGLE[s], shadow: d.casting.includes(s), priority: 0 });
  return sessionDoc(id, SIZE, {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 10, 0], target: [0, 0, 0], view_width: SIZE[0] / PX_PER_M, near: 0.1, far: 100 } },
    sky: DARK_SKY,
    white: matte(RHO),
    plane: box([6, 0.2, 6], [0, -0.1, 0], { material: 'white' }),
    post: box([0.3, 1, 0.3], [0, 0.5, 0], { material: 'white' }),
    [d.first]: light(d.first),
    [OTHER[d.first]]: light(OTHER[d.first]),
  }, { light_policy: {} });
}
export const viewCall = (doc: string, frames: number): JsonObject => ({ call: 'view3d', doc, look: PLAIN_LOOK, size: SIZE, frames, capture: [0], targets: ['linear'] });

export function draw(bin: string, out: string, calls: JsonObject[]): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 ** 31, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const line = (run.stdout ?? '').split('\n').find((l) => l.trim() !== '');
  let answer: JsonValue = null;
  try { answer = line === undefined ? null : (JSON.parse(line) as JsonValue); } catch { answer = null; }
  const replies = isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'].filter(isObject) : [];
  if (replies.length !== calls.length) {
    blocked(`deep-gpu run answered no frames to read (exit ${run.status}, ${run.signal ?? 'no signal'}): ${line?.slice(0, 1500) ?? 'no answer'}; stderr: ${(run.stderr ?? '').slice(-2000)}`);
  }
  return replies;
}

export function frameAt(reply: JsonObject, n: number, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  if (reply['code'] !== undefined) blocked(`${what}: view3d refused the document, so there is no frame to read: ${shown(reply)}`);
  const frames = Array.isArray(reply['frames']) ? reply['frames'].filter(isObject) : [];
  return frames.find((f) => f['frame'] === n) ?? blocked(`${what}: frame ${n} is not in the reply`);
}

export type Plane = (px: number, py: number, c: number) => number;
export function planeOf(out: string, frame: JsonObject, what: string): Plane {
  const hash = frame['linear'];
  const path = typeof hash === 'string' ? join(out, `${hash}.f32`) : '';
  if (!path || !existsSync(path)) blocked(`${what}: frame ${String(frame['frame'])} wrote no linear target`);
  const file = readFileSync(path);
  if (file.length !== SIZE[0] * SIZE[1] * 16) blocked(`${what}: the linear target holds ${file.length} bytes, not ${SIZE[0]} × ${SIZE[1]} f32 RGBA pixels`);
  return (px, py, c) => file.readFloatLE((py * SIZE[0] + px) * 16 + c * 4);
}

type Place = 'east' | 'west' | 'open';
const PATCH: Record<Place, { name: string; x: [number, number]; z: [number, number] }> = {
  east: { name: 'east of the post (x 0.35 to 0.95 m), where sun_b\'s shadow can fall,', x: [0.35, 0.95], z: [-0.07, 0.07] },
  west: { name: 'west of the post (x −0.95 to −0.35 m), where sun_a\'s shadow can fall,', x: [-0.95, -0.35], z: [-0.07, 0.07] },
  open: { name: 'away from the post (z 0.55 to 0.85 m), where no shadow can fall,', x: [-0.95, 0.95], z: [0.55, 0.85] },
};
const SHADOW_FALLS: Record<SunId, Place> = { sun_a: 'west', sun_b: 'east' };

export function luxOver(plane: Plane, place: Place): V3 {
  const { x, z } = PATCH[place];
  const values: [number[], number[], number[]] = [[], [], []];
  for (let py = 0; py < SIZE[1]; py++) {
    for (let px = 0; px < SIZE[0]; px++) {
      const wx = (px + 0.5 - SIZE[0] / 2) / PX_PER_M; const wz = (py + 0.5 - SIZE[1] / 2) / PX_PER_M;
      if (wx >= x[0] && wx <= x[1] && wz >= z[0] && wz <= z[1]) for (let c = 0; c < 3; c++) values[c]!.push(plane(px, py, c));
    }
  }
  return values.map((v) => (Math.PI * median(v)) / RHO) as V3;
}

export function litBy(lux: Lux, suns: SunId[]): V3 {
  const sin = Math.sin(rad(ELEVATION));
  return [0, 1, 2].map((c) => suns.reduce((sum, s) => sum + lux[s] * TINT[s][c]!, 0) * sin) as V3;
}
const LIGHTINGS: [string, SunId[]][] = [['both suns', ['sun_a', 'sun_b']], ['sun_a alone', ['sun_a']], ['sun_b alone', ['sun_b']], ['neither sun', []]];

export function shadowFailures(plane: Plane, lux: Lux, owner: SunId, what: string): string[] {
  const open = litBy(lux, ['sun_a', 'sun_b']);
  const off = (got: V3, want: V3): number => Math.max(...got.map((g, c) => Math.abs(g - want[c]!) / open[c]!));
  const failures: string[] = [];
  for (const place of ['east', 'west', 'open'] as Place[]) {
    const shaded = place === SHADOW_FALLS[owner];
    const want = litBy(lux, shaded ? [OTHER[owner]] : ['sun_a', 'sun_b']);
    const got = luxOver(plane, place);
    if (off(got, want) <= TOLERANCE) continue;
    const [seen] = [...LIGHTINGS].sort((a, b) => off(got, litBy(lux, a[1])) - off(got, litBy(lux, b[1])))[0]!;
    const meaning = shaded ? `${owner}'s shadow leaves ${OTHER[owner]}'s light alone` : 'both suns light it';
    failures.push(`${what}: the plane ${PATCH[place].name} reads ${fmt(got)} lx, as lit by ${seen}; there ${meaning}, ${fmt(want)} lx within ${TOLERANCE * 100}% of the open plane's ${fmt(open)}`);
  }
  return failures;
}

export const budgetNotices = (frame: JsonObject): JsonObject[] =>
  (Array.isArray(frame['notices']) ? frame['notices'].filter(isObject) : []).filter((n) => n['code'] === 'lights_over_budget');
export function namedIn(notice: JsonObject, list: 'lights' | 'shadows'): string[] {
  const named = notice[list];
  return (Array.isArray(named) ? named.map((v) => String(v)) : [`not a list: ${JSON.stringify(named)}`]).sort();
}

export interface Verdict { missing: string[]; failures: string[] }
export function judgeReport(frame0: JsonObject, loser: SunId, what: string, v: Verdict): void {
  const found = budgetNotices(frame0);
  if (found.length === 0) { v.missing.push(`${what}: frame 0 carries no lights_over_budget notice, where ${loser}'s lost shadow is due`); return; }
  if (found.length > 1) v.failures.push(`${what}: frame 0 carries ${found.length} lights_over_budget notices: ${shown(found)}`);
  const shadows = namedIn(found[0]!, 'shadows'); const lights = namedIn(found[0]!, 'lights');
  if (shadows.join() !== loser) v.failures.push(`${what}: frame 0 reports ${shadows.join(', ') || 'no light'} as losing its shadow, not ${loser} alone`);
  if (lights.length > 0) v.failures.push(`${what}: frame 0 reports ${lights.join(', ')} left out of the lights, though both suns light the plane`);
}

export function settle(v: Verdict, what: string): void {
  if (v.missing.length > 0) blocked(`${what}:\n  ${[...v.missing, ...v.failures].join('\n  ')}`);
  none(v.failures, what);
}
