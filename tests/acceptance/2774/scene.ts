import { expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { box, matte, pixelsWhere, sceneDoc, sha256, type JsonObject, type Reader, type Size, type V3 } from './helpers.ts';

export const SIZE: Size = [288, 224];
export const RADIUS = 0.5;
export const CENTER: V3 = [0, RADIUS, 0];
export const CATCHER = 'catcher';
export const BALL = 'ball';
const FLOOR = { size: [2.6, 0.02, 2.9] as V3, middle: [0, -0.01, -0.2] as V3 };
const TARGET: V3 = [0, 0.1, -0.35];
const DISTANCE = 5;
const FOV = 36;
export const MARGIN = 0.03;
export const HIGH = 45;
export const LOW = 12;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const along = (from: V3, direction: V3, t: number): V3 => [from[0] + direction[0] * t, from[1] + direction[1] * t, from[2] + direction[2] * t];

const eyeAt = (elevation: number): V3 => {
  const a = (elevation * Math.PI) / 180;
  return [TARGET[0] + DISTANCE * Math.cos(a), TARGET[1] + DISTANCE * Math.sin(a), TARGET[2]];
};
export function rayThrough(x: number, y: number, elevation = HIGH): V3 {
  const f = unit(sub(TARGET, eyeAt(elevation))); const r = unit(cross(f, [0, 1, 0])); const u = cross(r, f);
  const focal = Math.max(...SIZE) / 2 / Math.tan((FOV * Math.PI) / 360);
  const [across, up] = [(x - SIZE[0] / 2) / focal, (SIZE[1] / 2 - y) / focal];
  return unit([f[0] + r[0] * across + u[0] * up, f[1] + r[1] * across + u[1] * up, f[2] + r[2] * across + u[2] * up]);
}
export function passesWithin(x: number, y: number, radius: number, elevation = HIGH): boolean {
  const toBall = sub(CENTER, eyeAt(elevation));
  return Math.hypot(...cross(toBall, rayThrough(x, y, elevation))) < radius;
}
export function onFloor(x: number, y: number, elevation = HIGH): V3 | null {
  if (passesWithin(x, y, RADIUS + MARGIN, elevation)) return null;
  const eye = eyeAt(elevation); const ray = rayThrough(x, y, elevation);
  if (ray[1] >= 0) return null;
  const p = along(eye, ray, -eye[1] / ray[1]);
  return Math.abs(p[0] - FLOOR.middle[0]) < FLOOR.size[0] / 2 - MARGIN && Math.abs(p[2] - FLOOR.middle[2]) < FLOOR.size[2] / 2 - MARGIN ? p : null;
}
export function seesNothing(x: number, y: number): boolean {
  if (passesWithin(x, y, RADIUS + MARGIN)) return false;
  const eye = eyeAt(HIGH); const p = along(eye, rayThrough(x, y), -eye[1] / rayThrough(x, y)[1]);
  return Math.abs(p[0] - FLOOR.middle[0]) > FLOOR.size[0] / 2 + 2 * MARGIN || Math.abs(p[2] - FLOOR.middle[2]) > FLOOR.size[2] / 2 + 2 * MARGIN;
}

export const KEY_ABOVE_THE_HORIZON: V3 = [0, Math.SQRT1_2, Math.SQRT1_2];
export const STRAIGHT_UP: V3 = [0, 1, 0];
export type Place = 'shadow' | 'light' | 'edge';
export function placeUnder(toLight: V3, p: V3): Place {
  const toBall = sub(CENTER, p);
  const off = Math.hypot(...cross(toBall, toLight));
  if (off > RADIUS + MARGIN) return 'light';
  return off < RADIUS - MARGIN && dot(toBall, toLight) > 0 ? 'shadow' : 'edge';
}

export interface Block { at: Size; pixels: Size[] }
const BLOCK = 16;
export function blocksWhere(keep: (p: V3) => boolean): Block[] {
  const blocks: Block[] = [];
  for (let y = 0; y + BLOCK <= SIZE[1]; y += BLOCK) for (let x = 0; x + BLOCK <= SIZE[0]; x += BLOCK) {
    const pixels = pixelsWhere([BLOCK, BLOCK], (dx, dy) => { const p = onFloor(x + dx + 0.5, y + dy + 0.5); return p !== null && keep(p); });
    if (pixels.length === BLOCK * BLOCK) blocks.push({ at: [x, y], pixels: pixels.map(([dx, dy]) => [x + dx, y + dy]) });
  }
  return blocks;
}
export const meanOver = (pixels: Size[], value: (x: number, y: number) => number): number => pixels.reduce((sum, [x, y]) => sum + value(x, y), 0) / pixels.length;
export const alphaOf = (picture: Reader): ((x: number, y: number) => number) => (x, y) => picture(x, y)[3];

export const catching = (kind: 'shadow' | 'shadow_and_ao', strength = 1): JsonObject => {
  const plain = matte([0.5, 0.5, 0.5]);
  return { ...plain, params: { ...(plain['params'] as JsonObject), catch: kind, catch_strength: strength } };
};
export const sun = (illuminance: number, rot: V3): JsonObject => ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: true }, at: { rot } });
export const key = (onTheGround: number): JsonObject => sun(onTheGround * Math.PI * Math.SQRT2, [-45, 0, 0]);
export const fromAbove = (onTheGround: number): JsonObject => sun(onTheGround * Math.PI, [-90, 0, 0]);
export function uniformEnvironment(out: string): { sha: string; assets: Record<string, string> } {
  const [w, h] = [8, 4];
  const body = Buffer.alloc(w * h * 4);
  for (let k = 0; k < w * h; k++) body.set([128, 128, 128, 129], k * 4);
  const bytes = Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, 'latin1'), body]);
  const sha = sha256(bytes); const path = join(out, `${sha}.hdr`);
  writeFileSync(path, bytes);
  return { sha, assets: { [sha]: path } };
}
export interface Ground { material: JsonObject | null; ball: V3; lights: Record<string, JsonObject>; environment?: string; elevation?: number; extra?: JsonObject }
export function ballOn(id: string, g: Ground): JsonObject {
  return sceneDoc(id, SIZE, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: eyeAt(g.elevation ?? HIGH), target: TARGET, fov: FOV, near: 0.05, far: 100, ...(g.environment ? { leaves_out: ['sky'] } : {}) } },
    ...(g.environment ? { sky: { kind: 'sky@1', params: { ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], environment: { from: g.environment, intensity: 1 } } } } : {}),
    ...g.lights,
    paint: matte(g.ball),
    [BALL]: { kind: 'ball@1', params: { radius: RADIUS, segments: 256 }, at: { pos: CENTER }, material: 'paint' },
    ...(g.material ? { ground: g.material, [CATCHER]: box(FLOOR.size, FLOOR.middle, 'ground') } : {}),
  }, g.extra);
}
export const enough = (count: number, least: number, what: string): void => expect(count, `the frame holds at least ${least} ${what}`).toBeGreaterThanOrEqual(least);
