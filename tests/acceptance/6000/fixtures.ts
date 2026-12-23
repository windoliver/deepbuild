import { add, degrees, inWorld, targetOf, unit, type Box, type Cam, type Size, type V3 } from './geometry.ts';
import type { JsonObject } from './helpers.ts';
import type { Placed } from './judges.ts';

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(): JsonObject {
  return {
    id: 'look-6000', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #6000 acceptance look with no ao, bloom or depth of field.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}


const LAYER = 'main';
function stored(id: string, profile: string, title: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const rows = Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }] as const);
  return {
    format: 1, id, profile, title, description: `${title}: a #6000 acceptance fixture.`, size, seed: 6000, transport: { span: '1s' },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: LAYER, order: 'a0' } }, ...extra, items: Object.fromEntries(rows),
  };
}
const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
const paint = (color: V3, roughness: number, more: JsonObject = {}): JsonObject => material({ base_color: [...color, 1], metallic: 0, roughness, ...more });
const box = (size: V3, pos: V3, mat: string, more: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat, ...more });
const plate = (size: [number, number], cells: number, mat: string): JsonObject => ({ kind: 'plate@1', params: { grid: [cells, cells], size }, at: { pos: [0, 0, 0] }, material: mat });

export const HELD = 'held_box';
export const CRATE = 'crate';
export const WALL = 'wall';
export const SUN = 'noon_sun';
export const GROUND = 'ground';
export const MIRROR = 'mirror_floor';
export const POND = 'pond';
export const TRIANGLES = 12;
export const SIZE: Size = [480, 360];
export const BOX: Box = { size: [0.1, 0.1, 0.6], at: [0.03, -0.1, -0.25] };
const EYE: V3 = [0, 1, 0];
export const TOWARD_SUN = unit([0.6, 0.8, 0.2]);
const NEAR_AND_FAR = { near: 0.01, far: 100 };

const camera = (cam: Cam): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position: [...cam.position], target: targetOf(cam), fov: cam.fov, ...NEAR_AND_FAR } });
const sun = (): JsonObject => ({
  kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: true, cascades: 2 },
  at: { rot: [degrees(Math.asin(-TOWARD_SUN[1])), degrees(Math.atan2(TOWARD_SUN[0], TOWARD_SUN[2])), 0] },
});
const sky = (ambient: boolean): JsonObject => ({
  kind: 'sky@1', params: { top: [0.35, 0.45, 0.6, 1], low: [0.75, 0.75, 0.72, 1], ambient_top: ambient ? [0.25, 0.25, 0.25] : [0, 0, 0], ambient_low: ambient ? [0.12, 0.12, 0.12] : [0, 0, 0] },
});
export type Item = 'held' | 'plain' | 'none';
export interface Hold { fov?: number; by?: string }
function theBox(as: Item, cam: Cam, place: Box, hold: Hold, casts: boolean): Record<string, JsonObject> {
  if (as === 'none') return {};
  const own = as === 'held'
    ? { at: { pos: [...place.at] }, held: { camera: hold.by ?? 'cam_a', ...(hold.fov === undefined ? {} : { fov: hold.fov }) } }
    : { at: { pos: inWorld(cam, place.at), ...(cam.pitch === 0 ? {} : { rot: [cam.pitch, 0, 0] }) }, ...(casts ? {} : { cast_shadow: false }) };
  return { [HELD]: { ...box(place.size, place.at, 'box_red'), ...own } };
}
const PAINTS = { box_red: paint([0.8, 0.06, 0.05], 0.6), grey: paint([0.5, 0.5, 0.5], 0.9), pine: paint([0.5, 0.35, 0.2], 0.8) };
const REQUIRES = { modules: { scene3d: '^1' } };

export interface Room { as: Item; fov?: number; wall?: boolean; roof?: boolean; sun?: boolean; ground?: boolean; ambient?: boolean; hold?: Hold; size?: Size }
export const eyeOf = (o: Room): Cam => ({ position: EYE, pitch: 0, fov: o.fov ?? 90 });
export function room(o: Room): JsonObject {
  const cam = eyeOf(o);
  return stored('room', 'scene', 'A box held before an eye', o.size ?? SIZE, {
    cam_a: camera(cam), sky: sky(o.ambient !== false), ...PAINTS,
    ...(o.sun === false ? {} : { [SUN]: sun() }),
    ...(o.ground === false ? {} : { [GROUND]: box([12, 0.1, 12], [0, -0.05, 0], 'grey') }),
    ...(o.wall ? { [WALL]: box([3, 3, 0.1], [0, 1, -0.3], 'pine') } : {}),
    ...(o.roof ? { roof: box([6, 0.1, 6], [0, 2.25, 0], 'pine') } : {}),
    ...theBox(o.as, cam, BOX, o.hold ?? {}, false),
  }, { camera: 'cam_a', requires: REQUIRES, budget: { class: 'showpiece' } });
}

export type Floor = 'ground' | 'mirror' | 'pond';
const FLOORS: Record<Floor, Record<string, JsonObject>> = {
  ground: { [GROUND]: box([6, 0.1, 6], [0, -0.05, 0], 'grey') },
  mirror: { mirror_glass: paint([0.1, 0.1, 0.1], 0, { mirror: { strength: 1, blur: 0, plane: MIRROR } }), [MIRROR]: plate([6, 6], 1, 'mirror_glass') },
  pond: { pond_water: material({ roughness: 0, water: { waves: [{ direction: 0, length: 10, amplitude: 0, steepness: 0 }], ripples: { strength: 0 }, rain: 0, ior: 1.8 } }), [POND]: plate([6, 6], 32, 'pond_water') },
};
export const LOOKING_DOWN: Cam = { position: [0, 0.45, 0], pitch: -45, fov: 70 };
const YARD_BOX: Box = { size: BOX.size, at: [0.16, 0.05, -0.25] };
export const YARD: Placed = { cam: LOOKING_DOWN, box: YARD_BOX, id: HELD, ground: GROUND, mirrors: [MIRROR, POND], light: SUN, towardSun: TOWARD_SUN };
const BOX_IN_YARD = inWorld(LOOKING_DOWN, YARD_BOX.at);
export interface Yard { floor?: Floor; as: Item; through?: 'cam_a' | 'cam_b'; by?: string }
export function yard(o: Yard): JsonObject {
  const floor = o.floor ?? 'ground';
  return stored(`yard-${floor}`, 'scene', `A box held over a ${floor} floor`, SIZE, {
    cam_a: camera(LOOKING_DOWN), sky: sky(true), ...PAINTS, [SUN]: sun(), ...FLOORS[floor],
    cam_b: { kind: 'camera@1', params: { projection: 'perspective', position: add(BOX_IN_YARD, [1, 0.3, 0.5]), target: BOX_IN_YARD, fov: 50, ...NEAR_AND_FAR } },
    ...theBox(o.as, LOOKING_DOWN, YARD_BOX, o.by === undefined ? {} : { by: o.by }, true),
  }, { camera: o.through ?? 'cam_a', requires: REQUIRES, budget: { class: 'showpiece' } });
}

const uleb = (n: number): number[] => (n < 0x80 ? [n] : [(n & 0x7f) | 0x80, ...uleb(n >>> 7)]);
const f64Const = (v: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(v); return [0x44, ...b]; };
const STEPS_BETWEEN_SHOTS = 21;
const WRITES_AT = [0x41, 0x80, 0x20];
export function recoilProgram(): Uint8Array<ArrayBuffer> {
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
  const vec = (list: number[][]): number[] => [...uleb(list.length), ...list.flat()];
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const fn = (locals: number[][], body: number[]): number[] => { const b = [...vec(locals), ...body, 0x0b]; return [...uleb(b.length), ...b]; };
  const [phase, back, home] = [[0x20, 0x01], [...f64Const(0.025), 0xa2], [...f64Const(0.005), 0xa2]];
  const step = [
    0x20, 0x00, 0x42, STEPS_BETWEEN_SHOTS, 0x81, 0xb9, 0x21, 0x01, ...WRITES_AT, ...f64Const(0),
    ...phase, ...back, ...f64Const(12), ...phase, 0xa1, ...home, 0xa4, 0xa5, 0x39, 0x03, 0x00,
  ];
  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])), ...section(3, vec([[0x00], [0x00]])), ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, 0x41, 0x00, 0x0b], [0x7f, 0x00, ...WRITES_AT, 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([fn([], []), fn([[0x01, 0x7c]], step)])),
  ]);
}
export function recoilAfterStep(k: number): number {
  const phase = k % STEPS_BETWEEN_SHOTS;
  return phase <= 2 ? 0.025 * phase : Math.max(0, 0.005 * (12 - phase));
}
export function recoilDrawnAt(frame: number, fps: number): number {
  const [step, over] = [Math.floor((frame * 60) / fps), (frame * 60) % fps];
  const before = recoilAfterStep(Math.max(0, step - 1));
  return before + (recoilAfterStep(step) - before) * (over / fps);
}
export const RECOIL_SIZE: Size = [320, 240];
export function recoiling(program: string): JsonObject {
  const cam: Cam = { position: EYE, pitch: 0, fov: 70 };
  return stored('recoil', 'scene', 'A held box that kicks back', RECOIL_SIZE, {
    cam_a: camera(cam), sky: sky(true), ...PAINTS, [SUN]: sun(), [GROUND]: box([12, 0.1, 12], [0, -0.05, 0], 'grey'),
    recoil: { kind: 'logic@1', params: { program, step_rate: 60, reads: [], writes: { back: { type: 'f64', count: 1, interpolate: 'linear' } } } },
    ...theBox('held', cam, BOX, {}, false),
  }, {
    camera: 'cam_a', transport: { span: '4s' }, requires: { modules: { scene3d: '^1', logic: '^1', motion: '^1' } },
    drivers: { kick: { target: `items/${HELD}/at/pos/2`, expr: `back - ${-BOX.at[2]}`, vars: { back: 'recoil.back' } } },
  });
}

const CHECKED: Size = [320, 240];
export const CENTRED: Box = { size: BOX.size, at: [0, -0.1, -0.25] };
function checked(title: string, cam: Cam, items: Record<string, JsonObject>): JsonObject {
  return stored(title.toLowerCase().replaceAll(' ', '-'), 'scene', title, CHECKED, {
    cam_a: camera(cam), sky: sky(true), ...PAINTS, ...items, ...theBox('held', cam, CENTRED, { fov: cam.fov }, false),
  }, { camera: 'cam_a', requires: { modules: { scene3d: '^1', motion: '^1' } }, shots: { still: { start: '0s', end: '1s', camera: 'cam_a', move: 'hold', keyed: true } } });
}
export const BEHIND = { keep: [CRATE] };
export const HIDDEN_CRATE: Box = { size: [0.36, 0.3, 0.26], at: [0, -0.4, -2] };
export const HIDING_CAM: Cam = { position: EYE, pitch: 0, fov: 50 };
export const crateBehindBox = (): JsonObject => checked('A crate wholly behind a held box', HIDING_CAM, { [CRATE]: box(HIDDEN_CRATE.size, inWorld(HIDING_CAM, HIDDEN_CRATE.at), 'pine') });
export const AT_WALL = { clearance: 0.2, keep: [CRATE] };
export const eyeAtWall = (): JsonObject => checked('A held box reaching past a wall', { position: EYE, pitch: 0, fov: 70 }, {
  [WALL]: box([2, 1, 0.1], [0, 0.5, -0.3], 'grey'), [CRATE]: box([1.2, 1.2, 1.2], [0, 1.75, -4], 'pine'),
});

export function flatPage(held?: JsonObject): JsonObject {
  return stored('flat-page', 'film', 'A dot on a flat page', [320, 180], {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
    dot: { kind: 'rect@1', params: { box: [140, 70, 40, 40], paint: { fill: { role: 'accent' } } }, ...(held ? { held } : {}) },
  }, { camera: 'cam', locale: 'en' });
}
