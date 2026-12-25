import {
  DARK_SKY, box, channel, material, matte, ortho, sceneDoc, type JsonObject,
} from './helpers.ts';
import { dielectricLobe, rad, type Box, type Film, type Lambert, type Lobe, type OrthoCam, type PointLight, type Sphere, type V3 } from './reference.ts';


const camOf = (c: OrthoCam): JsonObject => ortho(c.position, c.target, c.width);
const emitter = (radiance: number): JsonObject =>
  material({ base_color: [0, 0, 0, 1], roughness: 1, specular_level: 0, emission: [1, 1, 1], emission_strength: radiance });
const lampBox = (b: Box, extra: JsonObject = {}): JsonObject => box(b.size, b.centre, { material: 'lamp_glow', ...extra });
const reflections = { light_policy: { rays: 'auto', effects: ['reflections'], per_sample: { reflection: 1 } } };

export const FLOOR = {
  cam: { position: [0, 0, 1], target: [0, 0, 0], width: 1.2, size: [240, 240] } as OrthoCam,
  wide: { position: [0, 0, 1], target: [0, 0, 0], width: 3.6, size: [480, 480] } as OrthoCam,
  lamp: { centre: [0, 0, 1.5], size: [2.4, 2.4, 0.2] } as Box,
  radiance: 25,
  smooth: 0.05,
  rough: 0.8,
  points: [[0, 0], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2], [0.3, -0.1]] as [number, number][],
};
export const floorLobe = (roughness: number): Lobe => dielectricLobe(roughness, 1.5, [1, 1, 1]);
export function floorDoc(roughness: number, cam: OrthoCam = FLOOR.cam): JsonObject {
  return sceneDoc(`floor-${roughness}`, cam.size, {
    cam: camOf(cam), sky: DARK_SKY, lamp_glow: emitter(FLOOR.radiance),
    floor_mat: material({ base_color: [0, 0, 0, 1], roughness, ior: 1.5 }),
    floor: box([6, 6, 0.1], [0, 0, -0.05], { material: 'floor_mat' }),
    lamp: lampBox(FLOOR.lamp),
  }, reflections);
}

const S20 = Math.sin(rad(20)); const C20 = Math.cos(rad(20));
const SUN_TILT = 44;
export const TINT = {
  cam: { position: [0, -10 * S20, 10 * C20], target: [0, 0, 0], width: 1.6, size: [640, 480] } as OrthoCam,
  wide: { position: [0, -0.1 - 10 * S20, 10 * C20], target: [0, -0.1, 0], width: 2, size: [640, 480] } as OrthoCam,
  lamp: { centre: [-0.8, 1.15, 2.95], size: [1.6, 2.9, 0.3] } as Box,
  radiance: 25,
  floor: dielectricLobe(0.05, 1.5, [1, 0, 0]),
  sphere: { centre: [0.4, 2.4 * S20, 2.4 * C20], radius: 0.5 } as Sphere,
  film: { roughness: 0.6, ior: 1.5, filmIor: 1.3, thicknessNm: 400 } as Film,
  sun: { toward: [0, -Math.sin(rad(SUN_TILT)), Math.cos(rad(SUN_TILT))] as V3, illuminance: 500 },
  lampPoints: [[-0.7, -0.3], [-0.6, -0.3], [-0.5, -0.3], [-0.4, -0.3], [-0.3, -0.3], [-0.7, 0.3], [-0.6, 0.3], [-0.5, 0.3], [-0.4, 0.3], [-0.3, 0.3]] as [number, number][],
  spherePoints: [[0.32, -0.47], [0.4, -0.47], [0.48, -0.47], [0.32, -0.44], [0.4, -0.44], [0.48, -0.44], [0.32, -0.41], [0.4, -0.41], [0.48, -0.41], [0.4, -0.38]] as [number, number][],
};
export function tintDoc(cam: OrthoCam = TINT.cam): JsonObject {
  return sceneDoc('tinted-floor', cam.size, {
    cam: camOf(cam), sky: DARK_SKY, lamp_glow: emitter(TINT.radiance),
    floor_mat: material({ base_color: [0, 0, 0, 1], roughness: 0.05, ior: 1.5, specular_color: [1, 0, 0] }),
    film_mat: material({ base_color: [0, 0, 0, 1], roughness: TINT.film.roughness, ior: TINT.film.ior, iridescence: { weight: 1, ior: TINT.film.filmIor, thickness: TINT.film.thicknessNm } }),
    floor: box([6, 6, 0.1], [0, 0, -0.05], { material: 'floor_mat' }),
    lamp: lampBox(TINT.lamp),
    bubble: { kind: 'ball@1', params: { radius: TINT.sphere.radius, segments: 256 }, at: { pos: TINT.sphere.centre }, material: 'film_mat' },
    sun: { kind: 'light.sun@1', params: { illuminance: TINT.sun.illuminance, color: [1, 1, 1], shadow: false }, at: { rot: [SUN_TILT, 0, 0] } },
  }, reflections);
}

const RHO = 0.7;
const wall = (centre: V3, size: V3, rho = RHO): Lambert => ({ centre, size, rho });
export const HOUSE = {
  surfaces: [
    wall([4, 2, -0.05], [8.4, 4.4, 0.1], 0.5),
    wall([4, 2, 2.65], [8.4, 4.4, 0.1]),
    wall([-0.1, 2, 1.3], [0.2, 4.4, 2.6]), wall([8.1, 2, 1.3], [0.2, 4.4, 2.6]),
    wall([4, -0.1, 1.3], [8, 0.2, 2.6]), wall([4, 4.1, 1.3], [8, 0.2, 2.6]),
    wall([4, 0.75, 1.3], [0.2, 1.5, 2.6]), wall([4, 3.25, 1.3], [0.2, 1.5, 2.6]), wall([4, 2, 2.35], [0.2, 1, 0.5]),
  ] as Lambert[],
  hall: [2, 2, 1.6] as V3,
  study: [6, 2, 1.6] as V3,
  power: 800,
  range: 30,
  spacing: 0.5,
  points: [[4.8, 1], [5.4, 1], [6, 1], [6.6, 1], [7.2, 1], [4.8, 3], [5.4, 3], [6, 3], [6.6, 3], [7.2, 3]] as [number, number][],
  cam: { position: [6.05, 2, 2.4], target: [6.05, 2, 0], width: 4.4, size: [440, 400] } as OrthoCam,
  wide: { position: [4, 2, 2.4], target: [4, 2, 0], width: 8.8, size: [704, 352] } as OrthoCam,
  fps: 10,
  carried: [0.5, 1.5] as [number, number],
  stop: 16,
  sought: 10,
};
export const lampAt = (pos: V3): PointLight => ({ pos, power: HOUSE.power, range: HOUSE.range });
export const movingCamX = (t: number): number => 5.7 + 0.2 * t;
export const movingCam = (t: number): OrthoCam => ({ ...HOUSE.cam, position: [movingCamX(t), 2, 2.4], target: [movingCamX(t), 2, 0] });

export interface HouseOptions { cam?: OrthoCam; carried?: boolean; moving?: boolean; history?: boolean }
export function houseDoc(o: HouseOptions = {}): JsonObject {
  const cam = o.moving ? movingCam(0) : o.cam ?? HOUSE.cam;
  const items: Record<string, JsonObject> = { cam: camOf(cam), sky: DARK_SKY, plaster: matte(RHO), boards: matte(0.5) };
  HOUSE.surfaces.forEach((s, k) => { items[k === 0 ? 'floor' : `wall_${k}`] = box(s.size, s.centre, { material: k === 0 ? 'boards' : 'plaster' }); });
  items['lamp'] = { kind: 'light.point@1', params: { power: HOUSE.power, color: [1, 1, 1], radius: 0.05, range: HOUSE.range, shadow: true }, at: { pos: HOUSE.hall } };
  items['bounce'] = { kind: 'light.probe@1', params: { type: 'irradiance', size: [8, 4, 2.6], irradiance: { spacing: HOUSE.spacing, bounces: 1, rays: 256 } }, at: { pos: [4, 2, 1.3] } };
  const channels: Record<string, JsonObject> = {};
  if (o.carried) channels['carry'] = channel('items/lamp/at/pos/0', [[HOUSE.carried[0], HOUSE.hall[0]], [HOUSE.carried[1], HOUSE.study[0]]]);
  if (o.moving) {
    channels['dolly'] = channel('items/cam/params/position/0', [[0, movingCamX(0)], [2, movingCamX(2)]]);
    channels['aim'] = channel('items/cam/params/target/0', [[0, movingCamX(0)], [2, movingCamX(2)]]);
  }
  return sceneDoc(o.carried ? 'house-carried' : 'house', cam.size, items, {
    light_policy: { rays: 'auto', effects: ['shadows', 'gi'], gi: { bounces: 1, ...(o.history ? { history: true } : {}) }, per_sample: { gi: 8 } },
    ...(Object.keys(channels).length ? { channels } : {}),
  });
}

export const HALL = { size: [320, 200] as [number, number] };
export function hallDoc(): JsonObject {
  const stone = { material: 'stone' };
  return sceneDoc('castle-hall', HALL.size, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [4.5, 1.8, -5.5], target: [0, 1.5, 3], fov: 70, near: 0.05, far: 200 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.45, 0.8, 1], low: [0.75, 0.7, 0.62, 1], ambient_top: [2400, 2800, 3600], ambient_low: [1600, 1500, 1300] } },
    stone: matte(0.6),
    polished: material({ base_color: [0.45, 0.42, 0.38, 1], roughness: 0.2 }),
    floor: box([10.4, 0.2, 12.4], [0, -0.1, 0], { material: 'polished' }), ceiling: box([10.4, 0.2, 12.4], [0, 4.1, 0], stone),
    wall_w: box([0.2, 4.2, 12.4], [-5.1, 2, 0], stone), wall_e: box([0.2, 4.2, 12.4], [5.1, 2, 0], stone), wall_n: box([10.4, 4.2, 0.2], [0, 2, -6.1], stone),
    south_l: box([3.7, 4.2, 0.2], [-3.35, 2, 6.1], stone), south_r: box([3.7, 4.2, 0.2], [3.35, 2, 6.1], stone),
    south_low: box([3, 1.5, 0.2], [0, 0.75, 6.1], stone), south_high: box([3, 1, 0.2], [0, 3.7, 6.1], stone),
    table: box([2.4, 0.8, 1.2], [-1.5, 0.4, 1], stone), pillar: box([0.6, 4, 0.6], [2.5, 2, -2], stone),
    sun: { kind: 'light.sun@1', params: { illuminance: 80_000, color: [1, 0.9, 0.8], shadow: true }, at: { rot: [-35, 0, 0] } },
    bounce: { kind: 'light.probe@1', params: { type: 'irradiance', size: [10, 4, 12], irradiance: { spacing: 1, bounces: 1 } }, at: { pos: [0, 2, 0] } },
  }, { light_policy: { rays: 'auto', effects: ['shadows', 'reflections', 'ao', 'gi'], ao: { length: 1 } } });
}
