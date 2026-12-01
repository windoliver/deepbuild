import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, SHA, SPARK_LOOK, arr, camera, inconclusive, look, markBox, num, obj, particlesItem, random, runGpu, sha256, show, str,
  type Checked, type JsonObject, type JsonValue, type Startup, type V3,
} from '../449/helpers.ts';

export {
  REPO, SHA, TIMEOUT, apng, checkOf, errors, evaluatedHash, failsNaming, flicks, fmt, fmtV, frameFlicks, framesOf, inconclusive, isObject, none, num,
  obj, particlesCall, passed, random, reading, refusalsNaming, requireGpu, secondsOf, sha256, show, str, useBins, useDir, writeJson,
  type Checked, type JsonObject, type JsonValue, type Particle, type Reading, type V3,
} from '../449/helpers.ts';

export const CRITERIA = {
  1: '#267.cf62376f', 2: '#267.be2f6f7c', 3: '#267.0badbc13', 4: '#267.0ccc1d50', 5: '#267.2c521bb6', 6: '#267.d7ff2799', 7: '#267.4e877ceb', 8: '#267.b62ca65d',
} as const;
export const ac = (n: keyof typeof CRITERIA): string => `AC${n} ${CRITERIA[n]}`;

export type Planted =
  | 'land_down_map_only' | 'land_one_layer' | 'land_layers_any_facing' | 'land_up_faces_along' | 'stretch_by_frame_interval' | 'stretch_normals_by_scale';
export function run(bin: string, out: string, calls: JsonObject[], s: { backend?: 'noop'; planted?: Planted } = {}): JsonObject[] {
  return runGpu(bin, out, calls, s as unknown as Startup);
}

export const G = 9.81;
export const CELL = 0.05;
export type MapName = 'down' | 'up' | '+x' | '-x' | '+z' | '-z';
export const SIX_MAPS: readonly MapName[] = ['down', 'up', '+x', '-x', '+z', '-z'];

export function sessionDoc(title: string, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
  return {
    format: 1, id: `doc-267-${slug}`, profile: 'scene', title, description: `${title}: a #267 acceptance fixture.`, size: [320, 240], seed: 267,
    ...('cam' in items ? { camera: 'cam' } : {}),
    requires: { modules: { scene3d: '^1', effects: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    ...extra,
    items: withIds,
  };
}
const DROPLETS: JsonObject = { draw: 'dot', ...SPARK_LOOK, size: 3 };
const flight = (velocity: V3, gravity: V3): JsonObject => ({ ballistic: { velocity, gravity, drag: 0 } });
const stream = (size: V3, count: number): JsonObject => ({ shape: { box: { size } }, rate: count, span: 1 });

export const WALL = { count: 4096, speed: 5, height: 1, face: 2, tall: 3, after: 0.4 } as const;
export function wallDoc(): JsonObject {
  return sessionDoc('Wall', {
    cam: camera([-2.6, 2.4, 6.2], [0.8, 1.2, 0], 40),
    floor: markBox([4, 0.25, 3], [0.25, -0.125, 0], 'floor'),
    wall: markBox([0.25, WALL.tall, 3], [2.125, 1.5, 0], 'block'),
    drops: particlesItem({
      count: WALL.count, emit: stream([0, 0, 2], WALL.count), life: [3, 3], motion: flight([WALL.speed, 0, 0], [0, 0, 0]),
      land: { on: 'arena', cell: CELL, maps: ['down', '+x'], then: 'rest' }, ...DROPLETS,
    }, [0, WALL.height, 0]),
  }, { transport: { span: '4s' }, collections: { arena: { members: ['floor', 'wall'] } } });
}

export const BRIDGE = { count: 4096, born: 1.5, top: 2, thick: 0.3, over: 3, overCount: 1024 } as const;
export function bridgeDoc(): JsonObject {
  const drops = (count: number, size: V3, y: number): JsonObject => particlesItem({
    count, emit: stream(size, count), life: [3, 3], motion: flight([0, 0, 0], [0, -G, 0]),
    land: { on: 'arena', cell: CELL, layers: 2, then: 'rest' }, ...DROPLETS,
  }, [0, y, 0]);
  return sessionDoc('Bridge', {
    cam: camera([6, 2.6, 6], [0, 0.9, 0], 40),
    floor: markBox([6, 0.25, 4], [0, -0.125, 0], 'floor'),
    bridge: markBox([2, BRIDGE.thick, 3], [0, BRIDGE.top - BRIDGE.thick / 2, 0], 'block'),
    under: drops(BRIDGE.count, [1.5, 0, 2.5], BRIDGE.born),
    over: drops(BRIDGE.overCount, [1.5, 0, 2.5], BRIDGE.over),
  }, { transport: { span: '4s' }, collections: { arena: { members: ['floor', 'bridge'] } } });
}

export const CEILING = { count: 4096, speed: 6, underside: 1, top: 1.25 } as const;
export function ceilingDoc(then: 'die' | 'rest'): JsonObject {
  return sessionDoc(`Ceiling ${then}`, {
    cam: camera([3.4, 0.2, 4.4], [0, 0.7, 0], 40),
    ground: markBox([4, 0.1, 4], [0, -0.06, 0], 'floor'),
    ceiling: markBox([3, CEILING.top - CEILING.underside, 3], [0, (CEILING.top + CEILING.underside) / 2, 0], 'block'),
    drops: particlesItem({
      count: CEILING.count, emit: stream([2, 0, 2], CEILING.count), life: [3, 3], motion: flight([0, CEILING.speed, 0], [0, -G, 0]),
      land: { on: 'arena', cell: CELL, maps: ['up'], then }, ...DROPLETS,
    }, [0, 0, 0]),
  }, { transport: { span: '4s' }, collections: { arena: { members: ['ceiling'] } } });
}

export const ROOM = { x: 2, y: 3, z: 2, count: 512, rate: 256, span: 2, from: [0.3, 1.2, -0.2] as V3 } as const;
export function roomDoc(): JsonObject {
  return sessionDoc('Room', {
    cam: camera([0, 1.5, 1.8], [0, 1.2, 0], 70),
    floor: markBox([4.4, 0.2, 4.4], [0, -0.1, 0], 'floor'),
    roof: markBox([4.4, 0.2, 4.4], [0, 3.1, 0], 'floor'),
    east: markBox([0.2, 3, 4.4], [2.1, 1.5, 0], 'block'),
    west: markBox([0.2, 3, 4.4], [-2.1, 1.5, 0], 'block'),
    north: markBox([4, 3, 0.2], [0, 1.5, -2.1], 'crate'),
    south: markBox([4, 3, 0.2], [0, 1.5, 2.1], 'crate'),
    paint: particlesItem({
      count: ROOM.count, emit: { shape: 'point', rate: ROOM.rate, span: ROOM.span }, life: [6, 6],
      motion: { ballistic: { v0: [4, 9], gravity: [0, -G, 0], drag: 0 }, bounce: { planes: [], restitution: 0.5, friction: 0, max: 3, then: 'rest' } },
      land: { on: 'room', cell: CELL, maps: [...SIX_MAPS], layers: 2, then: 'bounce' }, ...DROPLETS,
    }, ROOM.from),
  }, { transport: { span: '4s' }, collections: { room: { members: ['floor', 'roof', 'east', 'west', 'north', 'south'] } } });
}

export const HALL = { side: 30.025, count: 16 } as const;
export function hallDoc(cls: 'figure' | 'showpiece', layers: number): JsonObject {
  return sessionDoc(`Hall ${cls} ${layers}`, {
    cam: camera([0, 20, 60], [0, 15, 0], 50),
    hall: markBox([HALL.side, HALL.side, HALL.side], [0, HALL.side / 2, 0], 'floor'),
    paint: particlesItem({
      count: HALL.count, emit: { shape: 'point', bursts: [{ t: '0s', count: HALL.count }] }, life: [3, 3], motion: flight([0, 0, 0], [0, -G, 0]),
      land: { on: 'halls', cell: CELL, maps: [...SIX_MAPS], layers, then: 'rest' }, ...DROPLETS,
    }, [0, HALL.side + 1, 0]),
  }, { budget: { class: cls }, transport: { span: '2s' }, collections: { halls: { members: ['hall'] } } });
}

export const ARENA = {
  x: 94, z: 62, floor: 0.5, wall: 4, count: 65_536, layers: 2, maps: ['down', '+x', '-x', '+z', '-z'] as MapName[], scratch: 32, fps: 60, from: 60, frames: 300,
} as const;
export function arenaDoc(): JsonObject {
  const [hx, hz] = [ARENA.x / 2, ARENA.z / 2];
  return sessionDoc('Arena', {
    cam: camera([0, 60, 70], [0, 0, 0], 45),
    floor: markBox([ARENA.x, ARENA.floor, ARENA.z], [0, -ARENA.floor / 2, 0], 'floor'),
    east: markBox([0.5, ARENA.wall, ARENA.z], [hx - 0.25, ARENA.wall / 2, 0], 'block'),
    west: markBox([0.5, ARENA.wall, ARENA.z], [0.25 - hx, ARENA.wall / 2, 0], 'block'),
    north: markBox([ARENA.x - 1, ARENA.wall, 0.5], [0, ARENA.wall / 2, 0.25 - hz], 'block'),
    south: markBox([ARENA.x - 1, ARENA.wall, 0.5], [0, ARENA.wall / 2, hz - 0.25], 'block'),
    bridge: markBox([8, 0.3, ARENA.z - 1], [0, 2.85, 0], 'crate'),
    paint: particlesItem({
      count: ARENA.count, emit: stream([90, 0, 58], ARENA.count), life: [8, 8], motion: { ballistic: { v0: [3, 8], gravity: [0, -G, 0], drag: 0 } },
      land: { on: 'arena', cell: CELL, maps: [...ARENA.maps], layers: ARENA.layers, then: 'rest' }, ...DROPLETS, size: 1,
    }, [0, 2.2, 0]),
  }, { budget: { class: 'showpiece' }, transport: { span: '8s' }, collections: { arena: { members: ['floor', 'east', 'west', 'north', 'south', 'bridge'] } } });
}
export const ARENA_BOUNDS: V3 = [ARENA.x, ARENA.floor + ARENA.wall, ARENA.z];

export function spread(values: readonly number[], digits = 6): string {
  return values.length ? `${Math.min(...values).toFixed(digits)} to ${Math.max(...values).toFixed(digits)}` : 'none';
}

export function mapBytesBand(bounds: V3, maps: readonly MapName[], layers: number): [number, number] {
  const cells = (v: number): number => Math.round(v / CELL - 0.5);
  const sides = (m: MapName): [number, number] =>
    (m === 'down' || m === 'up' ? [cells(bounds[0]), cells(bounds[2])] : m === '+x' || m === '-x' ? [cells(bounds[1]), cells(bounds[2])] : [cells(bounds[0]), cells(bounds[1])]);
  let [low, high] = [0, 0];
  for (const m of maps) {
    const [a, b] = sides(m);
    low += a * b;
    high += (a + 2) * (b + 2);
  }
  return [4 * layers * low, 4 * layers * high];
}
export function mapBytesOf(c: Checked, id: string, what: string): number {
  const items = obj(obj(c.raw['estimate'], `${what}: estimate`)['items'], `${what}: estimate.items`);
  return num(obj(items[id], `${what}: estimate.items.${id}`)['map_bytes'], `${what}: estimate.items.${id}.map_bytes (README: the estimate's map_bytes)`);
}

export const view3dCall = (spec: JsonObject): JsonObject => ({ call: 'view3d', look: look(), size: [320, 240], ...spec });
export function drawnFrames(reply: JsonObject, what: string): JsonObject[] {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${show(reply)}`).toBeUndefined();
  return arr(reply['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`));
}
export function frameNumbered(frames: readonly JsonObject[], n: number, what: string): JsonObject {
  const f = frames.find((x) => x['frame'] === n);
  expect(f, `${what} drew frame ${n}`).toBeDefined();
  return f!;
}

export type M3 = [V3, V3, V3];
export interface MeshRow { row: number; of: string; linear: M3 }
export function meshRows(frame: JsonObject, id: string, what: string): MeshRow[] {
  const at = `${what}: frame ${String(frame['frame'])}: particles.${id}`;
  const item = obj(obj(frame['particles'], `${what}: frame ${String(frame['frame'])}: particles`)[id], at);
  return arr(item['mesh'], `${at}.mesh (README: view3d's mesh rows)`).map((v, i) => {
    const r = obj(v, `${at}.mesh[${i}]`);
    const rows = arr(r['linear'], `${at}.mesh[${i}].linear`).map((line, k) => arr(line, `${at}.mesh[${i}].linear[${k}]`).map((x, j) => num(x, `${at}.mesh[${i}].linear[${k}][${j}]`)));
    expect(rows.map((line) => line.length), `${at}.mesh[${i}].linear is three rows of three`).toEqual([3, 3, 3]);
    return { row: num(r['row'], `${at}.mesh[${i}].row`), of: str(r['of'], `${at}.mesh[${i}].of`), linear: rows as M3 };
  });
}
export const column = (m: M3, j: number): V3 => [m[0][j]!, m[1][j]!, m[2][j]!];
export const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V3): V3 => { const l = norm(a); return [a[0] / l, a[1] / l, a[2] / l]; };

export const STRETCH = { side: 0.02, velocity: [6, 8, 0] as V3, speed: 10, shutter: 0.01, long: 0.12, count: 4, at: 0.5, rates: [30, 144] } as const;
export type Orient = 'velocity' | 'tumble' | 'fixed' | 'unset';
export function stretchDoc(orient: Orient = 'velocity'): JsonObject {
  const drops = (velocity: V3, how: Orient, pos: V3): JsonObject => particlesItem({
    count: STRETCH.count, emit: { shape: 'point', bursts: [{ t: '0s', count: STRETCH.count }] }, life: [10, 10], motion: flight(velocity, [0, 0, 0]),
    draw: { mesh: { of: ['drop'], ...(how === 'unset' ? {} : { orient: how }), stretch: { shutter: STRETCH.shutter } } },
  }, pos);
  return sessionDoc(`Stretch ${orient}`, {
    cam: camera([3, 4, 2], [3, 4, 0], 30),
    drop: { kind: 'mark.box@1', params: { size: [STRETCH.side, STRETCH.side, STRETCH.side], paint: { fill: { role: 'block' } } }, visible: false },
    fast: drops(STRETCH.velocity, orient, [0, 0, 0]),
    resting: drops([0, 0, 0], 'velocity', [3, 4.2, 0]),
  }, { transport: { span: '2s' } });
}

export function rainDoc(): JsonObject {
  return sessionDoc('Stretched drops', {
    cam: camera([0, 2.6, 7.5], [0, 2.4, 0], 40),
    sky: { kind: 'sky@1', params: { top: [0.02, 0.03, 0.05, 1], low: [0.02, 0.03, 0.05, 1], ambient_top: [0.12, 0.14, 0.18], ambient_low: [0.06, 0.06, 0.06] } },
    sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false }, at: { rot: [-45, 90, 0] } },
    white: { kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, roughness: 1, specular_level: 0 } },
    ground: markBox([6, 0.1, 2], [0, -0.05, 0], 'floor'),
    ball: { kind: 'ball@1', params: { radius: 0.08, segments: 64 }, material: 'white', visible: false },
    rain: particlesItem({
      count: 64, emit: { shape: { box: { size: [4, 0, 0.5] } }, rate: 32, span: 2 }, life: [1, 1], motion: flight([0, 0, 0], [0, -G, 0]),
      draw: { mesh: { of: ['ball'], orient: 'velocity', stretch: { shutter: 0.05 } } },
    }, [0, 5, 0]),
  }, { transport: { span: '2s' } });
}

export const STREAK = {
  size: [1600, 400] as [number, number], width: 32, centre: 2.5, fps: 30, frame: 15, speed: 10, shutter: 1, radius: 1, long: 12, times: 6,
  light: [Math.SQRT1_2, Math.SQRT1_2, 0] as V3, material: 'white', points: 16, seed: 267,
} as const;
const PIXEL = STREAK.width / STREAK.size[0];
const LEFT = STREAK.centre - STREAK.width / 2;
const TOP = (STREAK.size[1] / 2) * PIXEL;
export function streakDoc(speed: number, lit: boolean): JsonObject {
  return sessionDoc(`Streak ${speed} ${lit ? 'lit' : 'unlit'}`, {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [STREAK.centre, 0, 50], target: [STREAK.centre, 0, 0], view_width: STREAK.width, near: 0.1, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    sun: { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: false }, at: { rot: [-45, 90, 0] } },
    [STREAK.material]: { kind: 'material@1', params: lit ? { base_color: [1, 1, 1, 1], metallic: 0, roughness: 1, specular_level: 0 } : { base_color: [1, 1, 1, 1], unlit: true } },
    ball: { kind: 'ball@1', params: { radius: STREAK.radius, segments: 256 }, material: STREAK.material, visible: false },
    streak: particlesItem({
      count: 1, emit: { shape: 'point', bursts: [{ t: '0s', count: 1 }] }, life: [10, 10], motion: flight([speed, 0, 0], [0, 0, 0]),
      draw: { mesh: { of: ['ball'], orient: 'velocity', stretch: { shutter: STREAK.shutter } } },
    }, [0, 0, 0]),
  }, { transport: { span: '2s' } });
}
export const streakCall = (doc: string): JsonObject =>
  view3dCall({ doc, size: STREAK.size, fps: STREAK.fps, from: STREAK.frame, frames: 1, capture: [STREAK.frame], targets: ['linear'], particles: ['streak'] });

export interface Linear { at: (x: number, y: number) => number }
export function readLinear(out: string, frame: JsonObject, size: [number, number], what: string): Linear {
  const hash = frame['linear'];
  expect(hash, `${what}: the frame's linear target, named by its SHA-256`).toMatch(SHA);
  const bytes = readFileSync(join(out, `${String(hash)}.f32`));
  expect(sha256(bytes), `${what}: the linear target hashes to its name`).toBe(hash);
  expect(bytes.length, `${what}: the linear target holds ${size[0]} × ${size[1]} RGBA f32 pixels`).toBe(size[0] * size[1] * 16);
  return { at: (x, y) => { const o = (y * size[0] + x) * 16; return (bytes.readFloatLE(o) + bytes.readFloatLE(o + 4) + bytes.readFloatLE(o + 8)) / 3; } };
}
export interface Outline { pixels: number; length: number; height: number; centre: number }
export function outline(unlit: Linear): Outline {
  const [w, h] = STREAK.size;
  let brightest = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) brightest = Math.max(brightest, unlit.at(x, y));
  let [x0, x1, y0, y1, pixels] = [w, -1, h, -1, 0];
  if (brightest > 0) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (unlit.at(x, y) <= brightest / 2) continue;
      pixels++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  return { pixels, length: pixels ? (x1 - x0 + 1) * PIXEL : 0, height: pixels ? (y1 - y0 + 1) * PIXEL : 0, centre: LEFT + ((x0 + x1 + 1) / 2) * PIXEL };
}
export const OUTLINE_SLACK = 2 * PIXEL;

export interface StreakPoint { pixel: [number, number]; across: [number, number]; sphere: V3 }
export function streakPoints(centre: number, times: number): StreakPoint[] {
  const rnd = random(STREAK.seed);
  const out: StreakPoint[] = [];
  const taken = new Set<string>();
  for (let tries = 0; out.length < STREAK.points; tries++) {
    if (tries > 100_000) throw Error(`streakPoints: fewer than ${STREAK.points} points pass the criterion's bounds`);
    const x0 = 0.3 + 0.6 * rnd();
    const turn = Math.PI * rnd();
    const px = Math.floor((centre + times * x0 - LEFT) / PIXEL);
    const py = Math.floor((TOP - Math.sqrt(1 - x0 * x0) * Math.cos(turn)) / PIXEL);
    const dx = LEFT + (px + 0.5) * PIXEL - centre;
    const dy = TOP - (py + 0.5) * PIXEL;
    const [sx, sy] = [dx / times, dy];
    const zz = 1 - sx * sx - sy * sy;
    if (zz < 0.09 || sx < 0.32 || sx > 0.88 || taken.has(`${px},${py}`)) continue;
    const sphere: V3 = [sx, sy, Math.sqrt(zz)];
    if (dot(unit([sx / times, sy, sphere[2]]), STREAK.light) < 0.22) continue;
    taken.add(`${px},${py}`);
    out.push({ pixel: [px, py], across: [dx, dy], sphere });
  }
  return out;
}
export const ownNormal = (p: StreakPoint, times: number): V3 => unit([p.sphere[0] / times, p.sphere[1], p.sphere[2]]);
export const scaledNormal = (p: StreakPoint, times: number): V3 => unit([p.sphere[0] * times, p.sphere[1], p.sphere[2]]);
export function shadeProblems(lit: Linear, points: readonly StreakPoint[], normalOf: (p: StreakPoint) => V3, what: string): string[] {
  const rows = points.map((p) => { const cosine = dot(normalOf(p), STREAK.light); return { p, cosine, radiance: lit.at(p.pixel[0], p.pixel[1]) }; });
  const ratios = rows.map((r) => r.radiance / r.cosine).sort((a, b) => a - b);
  const middle = (ratios[Math.floor((ratios.length - 1) / 2)]! + ratios[Math.ceil((ratios.length - 1) / 2)]!) / 2;
  const out: string[] = [];
  console.log(`${what}: radiance ÷ n · l at ${rows.length} points is ${spread(ratios, 5)}, ${middle.toFixed(5)} at the median`);
  rows.forEach((r, k) => {
    const at = `${STREAK.material}: point ${k} of ${rows.length} on ${what}, sphere point (${r.p.sphere.map((v) => v.toFixed(3)).join(', ')}) at pixel (${r.p.pixel.join(', ')})`;
    if (!(r.radiance > 1e-3)) { out.push(`${at}: reads radiance ${r.radiance.toFixed(5)}, unlit, where n · l is ${r.cosine.toFixed(4)}`); return; }
    const off = Math.abs(r.radiance / r.cosine - middle) / middle;
    if (!(off <= 0.01)) out.push(`${at}: reads radiance ${r.radiance.toFixed(5)}, ${(off * 100).toFixed(2)}% off ${middle.toFixed(5)} × n · l = ${(middle * r.cosine).toFixed(5)}`);
  });
  return out;
}

const MIB = 1024 * 1024;
export const SHOWPIECE = { operatorMs: 4, storageBytes: 128 * MIB } as const;
export const FIGURE_STORAGE = 32 * MIB;
export const OPERATOR_PASS = 'effects.particles';
export function operatorMs(frame: JsonObject, what: string): number {
  const passes = obj(frame['passes_ms'], `${what}: frame ${String(frame['frame'])}: passes_ms`);
  return num(passes[OPERATOR_PASS], `${what}: frame ${String(frame['frame'])}: passes_ms["${OPERATOR_PASS}"], it holds ${Object.keys(passes).join(', ') || 'nothing'}`);
}
export const p95 = (values: readonly number[]): number => { const s = [...values].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!; };
export function lane(code: string, input: JsonValue = null): JsonValue {
  const script = `import * as b from ${JSON.stringify(join(REPO, 'scripts', 'benchmark.mjs'))};\nconst input = JSON.parse(process.argv[1]);\nconst out = await (async () => { ${code} })();\nprocess.stdout.write(JSON.stringify(out ?? null));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(input)], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB });
  expect(r.status, `scripts/benchmark.mjs ran: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  return JSON.parse(r.stdout) as JsonValue;
}
export interface Load { start: number; end: number }
export const loadNow = (): number => loadavg()[0]!;
const judgeLimit = (limit: number, runs: number[], loads: Load[]): JsonObject =>
  obj(lane('return b.judgeLimit({ limit: input.limit, runs: input.runs, fingerprint: b.fingerprint(), loads: input.loads });', { limit, runs, loads: loads as unknown as JsonValue }), 'judgeLimit');
export function timingProblem(): string {
  const now = loadNow();
  const v = judgeLimit(1, [0, 0, 0, 0, 0], Array.from({ length: 5 }, () => ({ start: now, end: now })));
  return v['status'] === 'PASS' ? '' : String(v['reason'] ?? v['status']);
}
export function judge(name: string, limit: number, runs: number[], loads: Load[]): void {
  const v = judgeLimit(limit, runs, loads);
  const line = `${name}: ${String(v['status'])} ${runs.map((r) => r.toFixed(4)).join(', ')} against ${limit}, the load at each run's start and end ${loads.map((l) => `${l.start.toFixed(2)}-${l.end.toFixed(2)}`).join(', ')}${v['reason'] ? ` (${String(v['reason'])})` : ''}`;
  console.log(line);
  if (v['status'] === 'PASS') return;
  expect(v['status'], `FAIL: ${line}`).not.toBe('FAIL');
  inconclusive(line);
}
