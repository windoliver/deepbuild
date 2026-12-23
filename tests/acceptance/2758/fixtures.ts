import { grownSilhouette, lightAt, partings, pixelsWhere, writeJson, type JsonObject, type Shot, type Size } from './helpers.ts';

type V3 = [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: V3, b: V3): V3 => add(a, times(b, -1));
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => times(a, 1 / Math.hypot(...a));
const degrees = (radians: number): number => (radians * 180) / Math.PI;
const radians = (deg: number): number => (deg * Math.PI) / 180;

interface Cam { position: V3; target: V3; fov: number }
export const SIZE: Size = [480, 360];
const TRACED_SIZE: Size = [240, 180];
export const BALL = { id: 'ball', radius: 0.15, centre: [0, 0.15, 0] as V3 };
export const CARD = 'card';
const GROUND = 'ground';
export const MIRROR = 'mirror_floor';
export const POND = 'pond';
export const SUN = 'noon_sun';
const TOWARD_SUN = unit([-0.7, 0.8, 0.45]);
const LOOKING_DOWN = radians(15);
export const CAM_A: Cam = { position: add(BALL.centre, [0, Math.sin(LOOKING_DOWN), Math.cos(LOOKING_DOWN)]), target: BALL.centre, fov: 40 };
const CAM_B: Cam = { position: [1.1, 0.6, 0.8], target: BALL.centre, fov: 40 };
const GROWN_PX = 2;

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(o: { tone?: string; exposure?: number; samples?: number } = {}): JsonObject {
  return {
    id: 'look-2758', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #2758 acceptance look with no ao, bloom or depth of field.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: o.tone ?? 'none', exposure: o.exposure ?? -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: o.samples ?? 1, export: o.samples ?? 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}

const LAYER = 'main';
function stored(id: string, profile: string, title: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const rows = Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }] as const);
  return {
    format: 1, id, profile, title, description: `${title}: a #2758 acceptance fixture.`, size, seed: 2758, transport: { span: '1s' },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: LAYER, order: 'a0' } }, ...extra, items: Object.fromEntries(rows),
  };
}
const material = (params: JsonObject): JsonObject => ({ kind: 'material@1', params });
const paint = (color: V3, roughness: number, more: JsonObject = {}): JsonObject => material({ base_color: [...color, 1], metallic: 0, roughness, ...more });
const box = (size: V3, pos: V3, mat: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
const plate = (size: [number, number], cells: number, pos: V3, mat: string): JsonObject => ({ kind: 'plate@1', params: { grid: [cells, cells], size }, at: { pos }, material: mat });
const ball = (radius: number, pos: V3, mat: string, more: JsonObject = {}): JsonObject => ({ kind: 'ball@1', params: { radius, segments: 64 }, at: { pos }, material: mat, ...more });
function sunFrom(toward: V3, more: JsonObject = {}): JsonObject {
  const s = unit(toward);
  return { kind: 'light.sun@1', params: { illuminance: Math.PI, color: [1, 1, 1], shadow: true, cascades: 2, ...more }, at: { rot: [degrees(Math.asin(-s[1])), degrees(Math.atan2(s[0], s[2])), 0] } };
}
const camera = (cam: Cam, leavesOut?: readonly string[], more: JsonObject = {}): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position: [...cam.position], target: [...cam.target], fov: cam.fov, ...(leavesOut ? { leaves_out: [...leavesOut] } : {}), ...more } });
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.35, 0.45, 0.6, 1], low: [0.75, 0.75, 0.72, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.12, 0.12, 0.12] } };
const STILL_WATER: JsonObject = { waves: [{ direction: 0, length: 10, amplitude: 0, steepness: 0 }], ripples: { strength: 0 }, rain: 0 };

type Floor = 'ground' | 'mirror' | 'pond' | 'traced';
const FLOORS: Record<Floor, Record<string, JsonObject>> = {
  ground: { ground_grey: paint([0.5, 0.5, 0.5], 0.9), [GROUND]: box([6, 0.1, 6], [0, -0.05, 0], 'ground_grey') },
  mirror: { mirror_glass: paint([0.1, 0.1, 0.1], 0, { mirror: { strength: 1, blur: 0, plane: MIRROR } }), [MIRROR]: plate([6, 6], 1, [0, 0, 0], 'mirror_glass') },
  pond: { pond_water: material({ roughness: 0, water: STILL_WATER }), [POND]: plate([6, 6], 32, [0, 0, 0], 'pond_water') },
  traced: {
    ground_grey: paint([0.5, 0.5, 0.5], 0.9), mirror_steel: paint([0.95, 0.95, 0.95], 0, { metallic: 1 }),
    [GROUND]: box([6, 0.1, 3.05], [0, -0.05, -1.475], 'ground_grey'), [MIRROR]: box([6, 0.1, 2], [0, -0.05, 1.05], 'mirror_steel'),
  },
};
export type Through = 'cam_a' | 'cam_b';
export interface Yard { floor?: Floor; leavesOut?: readonly string[]; through?: Through; ball?: false; hiddenView?: number }
export function yard(o: Yard = {}): JsonObject {
  const floor = o.floor ?? 'ground';
  const items: Record<string, JsonObject> = {
    cam_a: camera(CAM_A, o.leavesOut), cam_b: camera(CAM_B), sky: SKY, [SUN]: sunFrom(TOWARD_SUN),
    card_red: paint([0.8, 0.05, 0.04], 0.8), ball_paint: paint([0.1, 0.35, 0.8], 0.6), ...FLOORS[floor],
    [CARD]: box([0.6, 0.36, 0.02], [0, 0.18, -0.3], 'card_red'),
  };
  if (o.ball !== false) items[BALL.id] = ball(BALL.radius, BALL.centre, 'ball_paint', o.hiddenView === undefined ? {} : { hidden_view: { opacity: o.hiddenView } });
  return stored(`yard-${floor}`, 'scene', `A ball before a red card on a ${floor} floor`, floor === 'traced' ? TRACED_SIZE : SIZE, items, {
    camera: o.through ?? 'cam_a', requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    ...(o.ball === false ? {} : { collections: { walker: { members: [BALL.id] } } }),
    ...(floor === 'traced' ? { light_policy: { rays: 'auto', effects: ['shadows', 'reflections'] } } : {}),
  });
}

let drawn = 0;
export function drawing(dir: string, document: JsonObject, fields: JsonObject = {}): JsonObject {
  drawn += 1;
  return { call: 'view3d', doc: writeJson(dir, `${String(document['id'])}-${drawn}`, document), look: look(), size: document['size']!, frames: 1, capture: 'every', targets: ['final', 'linear', 'ids'], ...fields };
}
export const RAYS_FRAME: JsonObject = { class: 'render_back', receipt: true };
export const FINAL_FRAME: JsonObject = { class: 'export', receipt: true, fps: 30, from: 0, export: { frames: 'path_traced', path: { samples: 1024, denoise: 'none' } } };

function rayThrough(cam: Cam, [w, h]: Size, x: number, y: number): V3 {
  const ahead = unit(sub(cam.target, cam.position)); const right = unit(cross(ahead, [0, 1, 0])); const up = cross(right, ahead);
  const focal = Math.max(w, h) / 2 / Math.tan(radians(cam.fov) / 2);
  return unit(add(ahead, add(times(right, (x + 0.5 - w / 2) / focal), times(up, (h / 2 - y - 0.5) / focal))));
}
function missesBallBy(from: V3, along: V3): number {
  const toBall = sub(BALL.centre, from); const near = dot(toBall, along);
  return near <= 0 ? Infinity : Math.hypot(...sub(toBall, times(along, near)));
}
function fromFloor(cam: Cam, size: Size, x: number, y: number, leaving: (ray: V3) => V3): number {
  const ray = rayThrough(cam, size, x, y);
  return ray[1] >= 0 ? Infinity : missesBallBy(add(cam.position, times(ray, -cam.position[1] / ray[1])), leaving(ray));
}
const shadowMiss = (cam: Cam, size: Size, x: number, y: number): number => fromFloor(cam, size, x, y, () => TOWARD_SUN);
const mirrorMiss = (cam: Cam, size: Size, x: number, y: number): number => fromFloor(cam, size, x, y, (ray) => [ray[0], -ray[1], ray[2]]);
const isMirror = (id: string | null): id is string => id === MIRROR || id === POND;
const EDGE = 0.02;
function regionOf(kept: Shot, cam: Cam): (x: number, y: number) => string {
  return (x, y) => {
    const id = kept.idAt(x, y);
    if (isMirror(id) && mirrorMiss(cam, kept.size, x, y) < BALL.radius + EDGE) return `the ball's reflection in the mirror ${id}`;
    if (id === GROUND && shadowMiss(cam, kept.size, x, y) < BALL.radius + EDGE) return `the shadow the light ${SUN} casts from the ball on ${id}`;
    return id ?? 'the sky';
  };
}
const beside = (kept: Shot): (x: number, y: number) => boolean => { const covered = grownSilhouette(kept, BALL.id, GROWN_PX); return (x, y) => !covered(x, y); };
export function leftOutFailures(left: Shot, kept: Shot, cam: Cam): string[] {
  const held = left.held(BALL.id);
  return [
    ...(kept.held(BALL.id) > 0 ? [] : [`the frame whose leaves_out is empty holds no pixel of the ${BALL.id}, so there is nothing to leave out`]),
    ...(held === 0 ? [] : [`the object-ID pass through camera A holds ${held} pixels of the ${BALL.id} it leaves out`]),
    ...partings(left, kept, grownSilhouette(kept, BALL.id, GROWN_PX), regionOf(kept, cam)),
  ];
}
const CORE = 0.8 * BALL.radius;
const LEAST_PIXELS = 300;
const mostly = (part: number, whole: number): boolean => whole >= LEAST_PIXELS && part >= 0.95 * whole;
export function missingShadow(got: Shot, bare: Shot, kept: Shot, cam: Cam): string[] {
  const open = beside(kept);
  const core = pixelsWhere(kept.size, (x, y) => open(x, y) && kept.idAt(x, y) === GROUND && shadowMiss(cam, kept.size, x, y) < CORE);
  const dark = core.filter((at) => { const lit = lightAt(bare, at); return lightAt(got, at).every((c, k) => c < 0.8 * lit[k]!); });
  return mostly(dark.length, core.length) ? [] : [`the light ${SUN} casts the ball's shadow on ${dark.length} of the ${core.length} pixels of ${GROUND} the ball hides from it`];
}
export function missingReflection(got: Shot, bare: Shot, kept: Shot, cam: Cam): string[] {
  const open = beside(kept);
  const core = pixelsWhere(kept.size, (x, y) => open(x, y) && isMirror(kept.idAt(x, y)) && mirrorMiss(cam, kept.size, x, y) < CORE);
  const parted = core.filter((at) => { const without = lightAt(bare, at); return lightAt(got, at).some((c, k) => Math.abs(c - without[k]!) > 0.02); });
  const mirrors = [...new Set(core.map(([x, y]) => String(kept.idAt(x, y))))].join(' and ') || 'floor';
  return mostly(parted.length, core.length) ? [] : [`the mirror ${mirrors} shows the ball at ${parted.length} of the ${core.length} pixels where a mirrored ray meets it`];
}

const CHECKED: Size = [320, 240];
const EYE: V3 = [0, 1, 0];
const clay = (color: V3, more: JsonObject = {}): JsonObject => material({ base_color: [...color, 1], unlit: true, double_sided: true, ...more });
export const CRATE = 'crate';
export const INSIDE = { clearance: 0.2, keep: [CRATE] };
export const BEHIND = { keep: [CRATE] };
function crateSeen(title: string, eye: V3, through: Through, crate: JsonObject): (withBall: boolean) => JsonObject {
  const cam: Cam = { position: eye, target: [0, 1, -4], fov: 40 };
  return (withBall) => stored(title.toLowerCase().replaceAll(' ', '-'), 'scene', `${title} through ${through}`, CHECKED, {
    cam_a: camera(cam, withBall ? [BALL.id] : [], { near: 0.05, far: 100 }), cam_b: camera(cam, undefined, { near: 0.05, far: 100 }), sky: SKY,
    ball_paint: clay([0.1, 0.35, 0.8]), pine: clay([0.5, 0.35, 0.2]), [CRATE]: crate, ...(withBall ? { [BALL.id]: ball(BALL.radius, EYE, 'ball_paint') } : {}),
  }, { camera: through, requires: { modules: { scene3d: '^1', motion: '^1' } }, shots: { still: { start: '0s', end: '1s', camera: through, move: 'hold', keyed: true } } });
}
export const insideBall = (through: Through, withBall = true): JsonObject => crateSeen('A camera at the centre of a ball', EYE, through, box([1.2, 1.2, 1.2], [0, 1, -4], 'pine'))(withBall);
export const crateBehindBall = (through: Through): JsonObject => crateSeen('A crate wholly behind a ball', add(EYE, [0, 0, 1]), through, box([0.4, 0.4, 0.4], [0, 1, -2], 'pine'))(true);

const WALKER_SIZE: Size = [720, 960];
const ONLOOKER_SIZE: Size = [1280, 720];
const limb = (path: V3[], radius: number, mat: string): JsonObject => ({ kind: 'tube@1', params: { path, radius, caps: 'round' }, material: mat });
export function walkerByPond(through: 'own_eyes' | 'onlooker'): JsonObject {
  const head: V3 = [0, 1.58, -0.26]; const range = { near: 0.05, far: 200 };
  const walker: Record<string, JsonObject> = {
    walker_head: ball(0.12, head, 'skin'), walker_torso: limb([[0, 0.88, 0.02], [0, 1.14, -0.06], [0, 1.36, -0.16]], 0.16, 'coat'),
    walker_arms: limb([[-0.7, 1.12, -0.34], [-0.4, 1.26, -0.24], [0, 1.38, -0.17], [0.4, 1.26, -0.24], [0.7, 1.12, -0.34]], 0.055, 'coat'),
    walker_front_leg: limb([[-0.1, 0.86, 0.02], [-0.17, 0.45, -0.24], [-0.21, 0.09, -0.36]], 0.075, 'denim'), walker_rear_leg: limb([[0.1, 0.86, 0.02], [0.17, 0.45, 0.1], [0.21, 0.11, 0.38]], 0.075, 'denim'),
  };
  return stored('walker-by-pond', 'scene', 'A walker stepping over a pond', through === 'own_eyes' ? WALKER_SIZE : ONLOOKER_SIZE, {
    own_eyes: camera({ position: head, target: [0, 0, -0.98], fov: 88 }, ['walker'], range), onlooker: camera({ position: [-3.3, 2, -3.7], target: [0.15, 0.62, -0.6], fov: 52 }, undefined, range),
    sky: { kind: 'sky@1', params: { top: [0.5, 0.8, 1.5, 1], low: [1.3, 1.25, 1.15, 1], ambient_top: [0.4, 0.45, 0.55], ambient_low: [0.35, 0.33, 0.3] } },
    low_sun: sunFrom([-0.25, 0.72, 0.9], { illuminance: 6, cascades: 4 }),
    grass: paint([0.3, 0.42, 0.16], 0.95), coat: paint([0.62, 0.16, 0.08], 0.7), denim: paint([0.08, 0.13, 0.28], 0.8), skin: paint([0.72, 0.5, 0.36], 0.6),
    dark_water: material({ roughness: 0, water: { ...STILL_WATER, ior: 1.8, absorption: { color: [0.01, 0.03, 0.04], depth: 0.2 } } }),
    near_bank: box([12, 0.3, 6], [0, -0.12, 3.3], 'grass'), far_bank: box([12, 0.3, 8], [0, -0.12, -5.1], 'grass'), pond_bed: box([12, 0.1, 1.4], [0, -0.5, -0.4], 'grass'),
    [POND]: plate([12, 1.4], 32, [0, 0, -0.4], 'dark_water'), ...walker,
  }, { camera: through, collections: { walker: { members: Object.keys(walker) } }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' } });
}

export function flatPage(leavesOut?: readonly string[]): JsonObject {
  return stored('flat-page', 'film', 'A dot on a flat page', [320, 180], {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320, ...(leavesOut ? { leaves_out: [...leavesOut] } : {}) } },
    dot: { kind: 'rect@1', params: { box: [140, 70, 40, 40], paint: { fill: { role: 'accent' } } } },
  }, { camera: 'cam', locale: 'en' });
}
