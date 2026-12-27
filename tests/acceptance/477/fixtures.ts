import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { coloredStage, glassPane, toward, type V3 } from '../448/helpers.ts';
import { responseOp, CEL_LIGHT, ZERO, ball } from '../485/helpers.ts';
import { towardSun, type CelScene, type Pinhole } from '../485/reference.ts';
import { DARK_SKY, REPO, view3d, box, channel, isObject, material, matte, sceneDoc, type JsonObject } from '../476/helpers.ts';
import { withRays } from './helpers.ts';

const step = (op: string, args: JsonObject): JsonObject => ({ op, args });
const withEffects = (doc: JsonObject): JsonObject => ({ ...doc, requires: { modules: { scene3d: '^1', effects: '^1' } } });
export const cameraOf = (cam: Pinhole): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position: cam.position, target: cam.target, fov: cam.fov, near: 0.05, far: 100 } });
const sun = (illuminance: number, rot: V3, params: JsonObject = {}): JsonObject => ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow: true, ...params }, at: { rot } });
const point = (power: number, pos: V3): JsonObject => ({ kind: 'light.point@1', params: { power, color: [1, 1, 1], radius: 0.05, shadow: true }, at: { pos } });

export const CEL = {
  cam: { position: [0, 1.5, 8], target: [0, -1.2, 0], fov: 34, size: [480, 640] } as Pinhole,
  centre: [0, 0, 0] as V3, base: [0.8, 0.5, 0.3] as V3, sunRot: [-45, 60, 0] as V3, floorY: -1.2,
  post: { centre: [2.6 * Math.sin(Math.PI / 3), 2.8, 2.6 * Math.cos(Math.PI / 3)] as V3, size: [0.5, 8, 0.5] as V3 },
};
export const celScene = (): CelScene => ({ cam: CEL.cam, centre: CEL.centre, radius: 1, toSun: towardSun(CEL.sunRot), post: CEL.post });
const celOp = (response: 'cel' | 'default'): JsonObject => responseOp(
  `The #477 sphere under its ${response} functions.`, response === 'cel' ? CEL_LIGHT : 'core.light@1', response === 'cel' ? ZERO : 'core.ambient@1',
  { bc: step('const@1', { value: CEL.base, type: 'vec3' }) }, { base_color: 'bc' },
);
export function celDoc(response: 'cel' | 'default'): JsonObject {
  return withRays(withEffects(sceneDoc(`cel-${response}`, CEL.cam.size, {
    cam: cameraOf(CEL.cam), sky: DARK_SKY, sun: sun(2, CEL.sunRot), op: celOp(response),
    toon: material({ base_color: [...CEL.base, 1], roughness: 0.5, op: 'op' }), grey: matte(0.5),
    mirror: material({ base_color: [1, 1, 1, 1], metallic: 1, roughness: 0 }),
    floor: box([14, 0.2, 14], [0, CEL.floorY - 0.1, 0], { material: 'mirror' }),
    ball: ball(1, CEL.centre, 'toon'), post: box(CEL.post.size, CEL.post.centre, { material: 'grey' }),
  })), ['shadows', 'reflections']);
}

export const PANES = { a: [0.8, 0.4, 0.6] as V3, b: [0.6, 0.8, 0.4] as V3, underA: [-0.25, 0, 0] as V3, underBoth: [0.25, 0, 0] as V3 };
export function panesDoc(order: 'a_first' | 'b_first'): JsonObject {
  const a = { mat_a: glassPane(PANES.a), pane_a: box([1, 0.01, 1], [0, 1, 0], { material: 'mat_a' }) };
  const b = { mat_b: glassPane(PANES.b), pane_b: box([1, 0.01, 1], [0.5, 1.2, 0], { material: 'mat_b' }) };
  return withRays(coloredStage(`panes-${order}`, 'low', order === 'a_first' ? { ...a, ...b } : { ...b, ...a }));
}

export const CAUSTIC = {
  centres: [-0.25, -0.15, -0.05, 0.05, 0.15, 0.25],
  level: (x: number, z: number): number => ((Math.floor(x * 10 + 1e-9) + Math.floor(z * 10 + 1e-9)) % 2 === 0 ? 1 : 0.25),
};
const CHECKER: JsonObject = {
  kind: 'gpu.material@1',
  params: {
    origin: 'composed', about: 'The #477 caustic: a checker of 1 and 0.25 in 0.1 m squares of x and z.', inputs: {}, cost: { ns_per_px: 50 },
    steps: {
      p: step('position@1', { space: 'world' }), px: step('split@1', { x: 'p', pick: 'x' }), pz: step('split@1', { x: 'p', pick: 'z' }),
      cx: step('clamp@1', { x: 'px', lo: -1000, hi: 1000 }), cz: step('clamp@1', { x: 'pz', lo: -1000, hi: 1000 }),
      sx: step('mul@1', { a: 'cx', b: 10 }), sz: step('mul@1', { a: 'cz', b: 10 }), fx: step('floor@1', { x: 'sx' }), fz: step('floor@1', { x: 'sz' }),
      cells: step('add@1', { a: 'fx', b: 'fz' }), half: step('mul@1', { a: 'cells', b: 0.5 }), odd: step('fract@1', { x: 'half' }), is_odd: step('gt@1', { a: 'odd', b: 0.25 }),
      level: step('select@1', { f: 1, t: 0.25, cond: 'is_odd' }), filter: step('compose@1', { x: 'level', y: 'level', z: 'level' }),
    },
    outputs: { shadow_filter: 'filter' },
  },
};
export const causticDoc = (): JsonObject => withRays(coloredStage('caustic-pane', 'low', {
  caustic: CHECKER, glass: glassPane([1, 1, 1], { op: 'caustic' }), pane: box([0.8, 0.01, 0.8], [0, 1, 0], { material: 'glass' }),
}));

export const GRASS = {
  cam: { position: [0, 3, 0.5], target: [0, 0, -0.8], fov: 40, size: [800, 800] } as Pinhole, times: [0, 1, 2, 3], fps: 2, lux: 3,
};
export function grassDoc(swaying: boolean): JsonObject {
  const wind = { direction: 0, speed: 5, gust: { scale: 20, strength: 0 } };
  return withRays(sceneDoc(`grass-${swaying ? 'swaying' : 'still'}`, GRASS.cam.size, {
    cam: cameraOf(GRASS.cam), sky: DARK_SKY, white: matte(0.8), green: matte(0.3), sun: sun(GRASS.lux, toward(45), { cascades: 1, shadow_far: 20 }),
    floor: box([8, 0.2, 8], [0, -0.1, 0], { material: 'white' }),
    blade: {
      kind: 'lathe@1', params: { outline: [[0.03, 0, false], [0.03, 0.5, false], [0.03, 0.98, false], [0, 1, false]], segments: 8 }, material: 'green', at: { pos: [0, 0, 0] },
      ...(swaying ? { modifiers: [{ kind: 'mod.sway@1', params: { amount: 0.3, wind, seed: 7 } }] } : {}),
    },
  }));
}

export function everyPassDoc(size: [number, number], seconds: number): JsonObject {
  const across = (path: string, a: number, b: number): JsonObject => channel(path, [[0, a], [seconds, b]]);
  const doc = withRays(withEffects(sceneDoc('every-pass', size, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: [0, 1, 0], orbit: { azimuth: 30, elevation: 20, distance: 9 }, fov: 45, near: 0.1, far: 100 } },
    sky: {
      kind: 'sky@1', params: {
        top: [0.2, 0.35, 0.7, 1], low: [0.7, 0.65, 0.6, 1], ambient_top: [0.5, 0.6, 0.8], ambient_low: [0.4, 0.35, 0.3], sun: 'sun',
        environment: { from: 'sky', intensity: 1, size: 128 }, froxels: { cells: [160, 90], slices: 64, range: 100 }, fog: [0.8, 0.8, 0.8], fog_density: 0.01,
      },
    },
    sun: sun(3, [-40, 30, 0], { cascades: 3 }), lamp_a: point(60, [-3, 2.5, 2]), lamp_b: point(60, [3, 2.5, -2]),
    stone: matte(0.6), polished: material({ base_color: [0.4, 0.4, 0.4, 1], roughness: 0.2 }), op: celOp('cel'),
    toon: material({ base_color: [...CEL.base, 1], roughness: 0.5, op: 'op' }),
    skin: material({ base_color: [0.9, 0.7, 0.6, 1], roughness: 0.5, subsurface: { weight: 1, radius: [0.012, 0.005, 0.003] } }),
    strand: material({ base_color: [0.3, 0.2, 0.1, 1], hair: { melanin: 0.6, roughness: 0.3, azimuthal_roughness: 0.3 } }),
    tint: glassPane(PANES.a),
    floor: box([14, 0.2, 14], [0, -0.1, 0], { material: 'polished' }), wall: box([8, 3, 0.2], [0, 1.5, -4], { material: 'stone' }),
    head: ball(0.6, [-1.5, 0.6, 0], 'skin'), figure: ball(0.6, [1.5, 0.6, 0], 'toon'), lock: box([0.3, 0.6, 0.02], [0, 0.3, 1.5], { material: 'strand' }),
    pane: box([1, 1, 0.02], [0, 1.2, 2.2], { material: 'tint' }), mover: box([0.5, 0.5, 0.5], [-2, 0.25, 2], { material: 'stone' }),
    mist: { kind: 'volume@1', params: { kind: 'fog', shape: 'box', size: [4, 2, 4], density: 0.05, albedo: [1, 1, 1], edge: 0.2 }, at: { pos: [0, 1, 0] } },
    bounce: { kind: 'light.probe@1', params: { type: 'irradiance', size: [12, 4, 12], irradiance: { spacing: 1, bounces: 1 } }, at: { pos: [0, 2, 0] } },
    caption: { kind: 'label@1', params: { target: 'figure', text: 'Figure' } },
  }, {
    transport: { span: `${seconds}s` },
    channels: { spin: across('items/cam/params/orbit/azimuth', 30, 390), slide: across('items/mover/at/pos/0', -2, 2) },
  })), ['shadows', 'reflections', 'ao', 'gi'], { shadowed: { points: 2 } });
  return doc;
}
export function asPayload(doc: JsonObject): JsonObject {
  const items = Object.fromEntries(Object.entries(doc['items'] as JsonObject).map(([id, item]) => {
    const { layer: _, ...rest } = item as JsonObject;
    return [id, rest];
  }));
  const { id: _, layers: __, ...rest } = doc;
  return { ...rest, items };
}

export function castleDoc(moving: boolean): JsonObject {
  const { channels, ...castle } = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.json'), 'utf8')) as JsonObject;
  const items = castle['items'] as JsonObject;
  for (const id of ['lamp_w_globe', 'lamp_e_globe']) {
    const lamp = items[id];
    if (!isObject(lamp) || !isObject(lamp['params'])) throw Error(`the castle holds no lamp ${id}`);
    lamp['params']['shadow'] = true;
  }
  return withRays({ ...castle, ...(moving ? { channels: channels! } : {}) }, ['shadows', 'reflections', 'ao'], { shadowed: { points: 2 } });
}
export function gridDoc(moving: boolean): JsonObject {
  return withRays(sceneDoc('probe-grid', [320, 200], {
    cam: cameraOf({ position: [0, 8, 24], target: [0, 6, 0], fov: 50, size: [320, 200] }), sky: DARK_SKY, wall: matte(0.6),
    floor: box([16, 0.2, 16], [0, -0.1, 0], { material: 'wall' }), block: box([4, 4, 4], [-3, 2, -3], { material: 'wall' }), lamp: point(2000, [2, 6, 2]),
    grid: { kind: 'light.probe@1', params: { type: 'irradiance', size: [16, 16, 16], irradiance: { spacing: 1, bounces: 1 } }, at: { pos: [0, 8, 0] } },
  }, moving ? { channels: { carry: channel('items/lamp/at/pos/0', [[0, 2], [2, 6]]), push: channel('items/block/at/pos/0', [[0, -3], [2, 0]]) } } : {}), ['shadows', 'gi']);
}
export function crowdDoc(): JsonObject {
  const boxes = Object.fromEntries(Array.from({ length: 2000 }, (_, k) => [`box_${k}`, box([0.5, 0.5, 0.5], [(k % 50) - 25, 0.25, Math.floor(k / 50) - 20], { material: 'grey' })]));
  return withRays(sceneDoc('crowd', [320, 200], {
    cam: cameraOf({ position: [0, 30, 40], target: [0, 0, 0], fov: 50, size: [320, 200] }), sky: DARK_SKY, grey: matte(0.5), sun: sun(3, [-50, 20, 0]),
    floor: box([60, 0.2, 60], [0, -0.1, 0], { material: 'grey' }), ...boxes,
  }, { channels: { hop: channel('items/box_0/at/pos/1', [[0, 0.25], [2, 4]]) } }));
}

const HD: [number, number] = [1920, 1080];
export const FRAMES = 12;
export const TIMED = Array.from({ length: FRAMES - 2 }, (_, k) => k + 2);
const castle = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as JsonObject;
const CASTLE_LOOK: JsonObject = { ...castle, ao: castle['ao'] ?? { radius: 1, strength: 1 } };
export const live = { class: 'live', fps: 24, from: 0, frames: FRAMES, capture: [FRAMES - 1], targets: ['final'], timings: true };
export const castleCall = (out: string, name: string, moving: boolean, extra: JsonObject = {}): JsonObject =>
  view3d(out, name, castleDoc(moving), HD, { ...live, look: CASTLE_LOOK, packs: [join(REPO, 'packs', 'composites-1.0.0')], ...extra });
