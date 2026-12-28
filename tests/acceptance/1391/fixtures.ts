import type { BoxScene, Slab } from './cornell.ts';
import {
  DARK_SKY, ball, box, emitting, envSky, material, matte, ortho, perspective, sceneDoc, writeAsset, type Asset, type JsonObject, type Size, type V3,
} from './helpers.ts';

export const PRODUCT_SIZE: Size = [320, 192];
export function productDoc(env: string, size: Size, pan: boolean): JsonObject {
  const glass = material({ base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5 });
  const sky: JsonObject = { kind: 'sky@1', params: { ...(envSky(env)['params'] as JsonObject), environment: { from: env, intensity: 0.5 } } };
  return sceneDoc('product', size, {
    cam: perspective([-0.3, 0.9, 2.4], [0, 0.2, 0], 40), sky,
    sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-50, 30, 0] } },
    stage_mat: material({ base_color: [0.5, 0.5, 0.5, 1], roughness: 0.6 }), glass,
    gold: material({ base_color: [1, 0.78, 0.34, 1], metallic: 1, roughness: 0.25 }),
    red: material({ base_color: [0.6, 0.08, 0.06, 1], roughness: 0.5 }),
    stage: box([4, 0.1, 4], [0, -0.05, 0], 'stage_mat'),
    bottle: ball(0.25, [-0.35, 0.25, 0], 'glass'),
    can: ball(0.2, [0.35, 0.2, 0.1], 'gold'),
    cube: box([0.3, 0.3, 0.3], [0.05, 0.15, -0.45], 'red'),
  }, pan ? { channels: { pan: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: '0s', value: -0.3, interp: 'linear' }, k1: { t: '10s', value: 0.3, interp: 'linear' } } } } } : {});
}

export const SLIT_SIZE: Size = [64, 64];
export const slitDoc = (): JsonObject => sceneDoc('slit', SLIT_SIZE, {
  cam: ortho([0, 0, 0.9], [0, 0, 0], 0.32), sky: DARK_SKY, plaster: emitting(matte([0.8, 0.8, 0.8]), 0.01), black: matte([0, 0, 0]),
  wall: box([4, 4, 0.1], [0, 0, -0.05], 'plaster'),
  jamb_left: box([4, 8, 0.001], [-2.0055, 0, 1], 'black'), jamb_right: box([4, 8, 0.001], [2.0055, 0, 1], 'black'),
  bulb: { kind: 'light.point@1', params: { power: 800, color: [1, 1, 1], radius: 0.2, range: 40, shadow: true }, at: { pos: [0, 0, 2] } },
});

export const EDGE_SIZE: Size = [48, 48];
export const EDGE_TILE = 4;
const EDGE_TILT = 20;
export function edgeDoc(): JsonObject {
  const bars: Record<string, JsonObject> = {};
  const turn = (EDGE_TILT * Math.PI) / 180;
  for (let k = -6; k <= 6; k++) bars[`bar_${k + 6}`] = { ...box([0.02, 4, 0.001], [0, 0, 0], 'black'), at: { pos: [0.04 * k * Math.cos(turn), 0.04 * k * Math.sin(turn), 0.5], rot: [0, 0, EDGE_TILT] } };
  return sceneDoc('edge', EDGE_SIZE, {
    cam: ortho([0, 0, 0.4], [0, 0, 0], 0.48), sky: DARK_SKY, plaster: emitting(matte([0.8, 0.8, 0.8]), 0.5), black: matte([0, 0, 0]),
    wall: box([4, 4, 0.1], [0, 0, -0.05], 'plaster'), ...bars,
    bulb: { kind: 'light.point@1', params: { power: 800, color: [1, 1, 1], radius: 0, range: 40, shadow: true }, at: { pos: [0, 0, 2] } },
  });
}

export const LAMPS_SIZE: Size = [256, 256];
const LAMPS_WIDTH = 4; const LAMP_POWER = 800; const LAMP_RANGE = 40; const LAMP_HEIGHT = 2;
const lampsAt = (count: 8 | 512): V3[] => {
  const [columns, rows, pitch] = count === 8 ? [4, 2, 1] : [32, 16, 0.5];
  return Array.from({ length: count }, (_, k) => [((k % columns) - (columns - 1) / 2) * pitch, (Math.floor(k / columns) - (rows - 1) / 2) * pitch, LAMP_HEIGHT]);
};
export function lampsDoc(count: 8 | 512): JsonObject {
  const lamps = Object.fromEntries(lampsAt(count).map((pos, k) => [`lamp_${String(k).padStart(3, '0')}`, { kind: 'light.point@1', params: { power: LAMP_POWER, color: [1, 1, 1], radius: 0, range: LAMP_RANGE, shadow: true }, at: { pos } }]));
  return sceneDoc(`lamps-${count}`, LAMPS_SIZE, {
    cam: ortho([0, 0, 0.9], [0, 0, 0], LAMPS_WIDTH), sky: DARK_SKY, plaster: matte([0.8, 0.8, 0.8]), wall: box([20, 20, 0.1], [0, 0, -0.05], 'plaster'), ...lamps,
  });
}
export function lampsMeanLuminance(count: 8 | 512): number {
  const lamps = lampsAt(count); let sum = 0; const step = 4;
  const at = (px: number): number => ((px + step / 2) / LAMPS_SIZE[0] - 0.5) * LAMPS_WIDTH;
  for (let y = 0; y < LAMPS_SIZE[1]; y += step) for (let x = 0; x < LAMPS_SIZE[0]; x += step) for (const [lx, ly, lz] of lamps) {
    const d2 = (at(x) - lx) ** 2 + (at(y) - ly) ** 2 + lz ** 2; const window = (1 - (d2 / LAMP_RANGE ** 2) ** 2) ** 2;
    sum += ((0.8 / Math.PI) * (LAMP_POWER / (4 * Math.PI)) * window * lz) / (d2 * Math.sqrt(d2));
  }
  return sum / ((LAMPS_SIZE[0] / step) * (LAMPS_SIZE[1] / step));
}

const HDR_SIZE: Size = [1440, 720];
const SUN_DEGREES = 0.5; const SUN_RADIANCE = 30_000; const SKY_RADIANCE = 0.25;
const SUN_AZIMUTH = 40;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const towardSky = (u: number, v: number): V3 => { const a = (u - 0.5) * 2 * Math.PI; const t = v * Math.PI; return [Math.sin(t) * Math.sin(a), Math.cos(t), -Math.sin(t) * Math.cos(a)]; };
export const sunDirection = (elevation: number): V3 => towardSky(0.5 + SUN_AZIMUTH / 360, 0.5 - elevation / 180);
function rgbe(value: number): number[] {
  const exponent = Math.floor(Math.log2(value)) + 1; const mantissa = Math.min(255, Math.floor((value / 2 ** exponent) * 256));
  return [mantissa, mantissa, mantissa, exponent + 128];
}
export function sunHdr(dir: string, elevation: number): Asset {
  const [w, h] = HDR_SIZE; const sun = sunDirection(elevation); const inside = Math.cos(radians(SUN_DEGREES / 2)); const fine = 8;
  const body = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const middle = towardSky((x + 0.5) / w, (y + 0.5) / h); let covered = 0;
    if (middle[0] * sun[0] + middle[1] * sun[1] + middle[2] * sun[2] > Math.cos(radians(1))) for (let k = 0; k < fine * fine; k++) {
      const d = towardSky((x + ((k % fine) + 0.5) / fine) / w, (y + (Math.floor(k / fine) + 0.5) / fine) / h);
      if (d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2] >= inside) covered += 1 / fine ** 2;
    }
    body.set(rgbe(SKY_RADIANCE + covered * SUN_RADIANCE), (y * w + x) * 4);
  }
  return writeAsset(dir, Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, 'latin1'), body]), '.hdr');
}
export const FLOOR_ALBEDO = 0.8;
export const SUNLIT_SIZE: Size = [64, 64];
export const sunlitFloorDoc = (env: string): JsonObject => sceneDoc('sunlit-floor', SUNLIT_SIZE, {
  cam: ortho([0, 5, 5], [0, 0, 0], 1), sky: envSky(env), pale: matte([FLOOR_ALBEDO, FLOOR_ALBEDO, FLOOR_ALBEDO]), floor: box([40, 0.1, 40], [0, -0.05, 0], 'pale'),
});
export const SUN_VIEW = { size: [128, 128] as Size, fov: 4 };
export const sunViewDoc = (env: string, elevation: number): JsonObject => sceneDoc('sun-view', SUN_VIEW.size, {
  cam: perspective([0, 0, 0], sunDirection(elevation), SUN_VIEW.fov), sky: envSky(env), pale: matte([0.5, 0.5, 0.5]), behind: box([0.1, 0.1, 0.1], [0, -3, 0], 'pale'),
});
export const skyRadiance = SKY_RADIANCE;

export const FURNACE_SIZE: Size = [256, 256];
function bowl(radius: number, wall: number): JsonObject {
  const arc = (r: number, from: number, to: number): [number, number, boolean][] =>
    Array.from({ length: 17 }, (_, k) => { const a = radians(from + ((to - from) * k) / 16); return [Math.abs(r * Math.cos(a)), r * Math.sin(a), k > 0 && k < 16]; });
  return { kind: 'lathe@1', params: { outline: [...arc(radius, -90, 0), ...arc(radius - wall, 0, -90)], segments: 256, caps: 'none' } };
}
export const furnaceDoc = (env: string): JsonObject => sceneDoc('furnace-diffuse', FURNACE_SIZE, {
  cam: perspective([0, 1.6, 2.2], [0, 0.15, 0], 50), sky: envSky(env), white: matte([1, 1, 1]),
  ball: ball(0.25, [-0.75, 0.25, 0], 'white'),
  bowl: { ...bowl(0.3, 0.02), at: { pos: [0, 0.3, 0] }, material: 'white' },
  corner_floor: box([0.7, 0.02, 0.7], [0.75, 0.01, -0.05], 'white'),
  corner_wall: box([0.7, 0.7, 0.02], [0.75, 0.36, -0.39], 'white'),
});

export const CORNELL_SIZE: Size = [64, 64];
const ALBEDO: Record<'white' | 'red' | 'green', V3> = { white: [0.5, 0.5, 0.5], red: [0.5, 0.15, 0.15], green: [0.15, 0.5, 0.15] };
const CORNELL_PARTS: [string, V3, V3, 'white' | 'red' | 'green'][] = [
  ['floor', [0, -0.05, 0], [2.2, 0.1, 2.2], 'white'], ['back', [0, 1, -1.05], [2.2, 2.2, 0.1], 'white'],
  ['left', [-1.05, 1, 0], [0.1, 2.2, 2.2], 'red'], ['right', [1.05, 1, 0], [0.1, 2.2, 2.2], 'green'],
  ['ceiling_back', [0, 2.05, -0.7], [2.2, 0.1, 0.8], 'white'], ['ceiling_front', [0, 2.05, 0.7], [2.2, 0.1, 0.8], 'white'],
  ['ceiling_left', [-0.7, 2.05, 0], [0.8, 0.1, 0.6], 'white'], ['ceiling_right', [0.7, 2.05, 0], [0.8, 0.1, 0.6], 'white'],
  ['tall', [-0.4, 0.6, -0.3], [0.5, 1.2, 0.5], 'white'], ['short', [0.4, 0.3, 0.3], [0.5, 0.6, 0.5], 'white'],
];
const CORNELL_CAM = { position: [0, 1, 3.4] as V3, target: [0, 1, 0] as V3, fov: 40 };
export function cornellDoc(env: string): JsonObject {
  const items: Record<string, JsonObject> = { cam: perspective(CORNELL_CAM.position, CORNELL_CAM.target, CORNELL_CAM.fov), sky: envSky(env), white: matte(ALBEDO.white), red: matte(ALBEDO.red), green: matte(ALBEDO.green) };
  for (const [id, pos, size, mat] of CORNELL_PARTS) items[id] = box(size, pos, mat);
  return sceneDoc('cornell', CORNELL_SIZE, items);
}
export function cornellScene(): BoxScene {
  const slabs: Slab[] = CORNELL_PARTS.map(([id, c, s, mat]) => ({ id, min: [c[0] - s[0] / 2, c[1] - s[1] / 2, c[2] - s[2] / 2], max: [c[0] + s[0] / 2, c[1] + s[1] / 2, c[2] + s[2] / 2], albedo: ALBEDO[mat] }));
  return { slabs, ...CORNELL_CAM, size: CORNELL_SIZE, environment: 1, bounces: 8 };
}
