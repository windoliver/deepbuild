import {
  DARK_SKY, WHITE_AMBIENT_SKY, box, look, material, materialOp, matte, meshAssets, meshItem, orthoDown, sceneDoc, sun, writeAsset, writeJson, type JsonObject,
} from './helpers.ts';
import { gridGlb } from './meshes.ts';
import type { Box, OrthoView, RectLight } from './reference.ts';

const RECT_POWER = 40;
export const RECT = {
  rho: 0.8,
  power: RECT_POWER,
  light: { centre: [0, 0, 2], size: [0.3, 0.3], radiance: RECT_POWER / (Math.PI * 0.3 * 0.3) } as RectLight,
  foot: 0.6,
  heights: { low: 0.05, high: 0.3 },
  view: { target: [0.36, 0, 0], width: 0.16, size: [320, 160] } as OrthoView,
  look: look({ exportSamples: 256 }),
};
export const rectBlock = (h: number): Box => ({ centre: [0, 0, h / 2], size: [RECT.foot, RECT.foot, h] });
export function rectDoc(h: number, cam: JsonObject = orthoDown(RECT.view.target, RECT.view.width, 1), size: [number, number] = RECT.view.size): JsonObject {
  return sceneDoc(`rect-${h}`, size, {
    cam, sky: DARK_SKY, floor_mat: matte(RECT.rho), black: material({ base_color: [0, 0, 0, 1], roughness: 1, specular_level: 0 }),
    floor: box([4, 4, 0.1], [0, 0, -0.05], { material: 'floor_mat' }),
    block: box([RECT.foot, RECT.foot, h], [0, 0, h / 2], { material: 'black' }),
    panel: { kind: 'light.area@1', params: { power: RECT.power, color: [1, 1, 1], shape: 'rect', size: RECT.light.size, shadow: true, range: 100 }, at: { pos: RECT.light.centre, rot: [0, 0, 0] } },
  }, { light_policy: { rays: 'auto', effects: ['shadows'], per_sample: { shadow: 4 } } });
}

export const FOOT = {
  reach: 1,
  cube: { centre: [0, 0, 0.5], size: [1, 1, 1] } as Box,
  view: { target: [1.3, 0, 0], width: 1.6, size: [800, 400] } as OrthoView,
  look: look({ exportSamples: 256, ao: true }),
};
export function aoDoc(cam: JsonObject = orthoDown(FOOT.view.target, FOOT.view.width, 3), size: [number, number] = FOOT.view.size): JsonObject {
  return sceneDoc('ao-foot', size, {
    cam, sky: WHITE_AMBIENT_SKY, grey: matte(0.8),
    floor: box([8, 8, 0.1], [0, 0, -0.05], { material: 'grey' }),
    cube: box(FOOT.cube.size, FOOT.cube.centre, { material: 'grey' }),
  }, { light_policy: { rays: 'auto', effects: ['ao'], ao: { length: FOOT.reach }, per_sample: { ao: 4 } } });
}

export const PLATE = {
  rho: 0.8,
  view: { target: [0, 0, 0], width: 1.2, size: [480, 480] } as OrthoView,
  stripes: [-0.3125, -0.0625, 0.1875, 0.4375],
  gaps: [-0.1875, 0.0625, 0.3125],
  rows: [-0.25, 0, 0.25],
};
const discardBy = (about: string, uvStep: JsonObject): JsonObject => materialOp(about, {
  uv: uvStep,
  u: { op: 'split@1', args: { x: 'uv', pick: 'x' } },
  k: { op: 'mul@1', args: { a: 'u', b: 4 } },
  f: { op: 'fract@1', args: { x: 'k' } },
  g: { op: 'lt@1', args: { a: 'f', b: 0.5 } },
  d: { op: 'discard_if@1', args: { cond: 'g' } },
  c: { op: 'const@1', args: { value: [0.8, 0.8, 0.8], type: 'vec3' } },
}, { base_color: 'c' });
export interface Drawn { doc: string; assets: Record<string, string> }
export function stripesDoc(out: string, withScreenPlate: boolean, cam: JsonObject = orthoDown(PLATE.view.target, PLATE.view.width, 0.5), size: [number, number] = PLATE.view.size): Drawn {
  const plate = writeAsset(out, gridGlb([4, 4], [1, 1]));
  const items: Record<string, JsonObject> = {
    cam, sky: DARK_SKY, grey: matte(PLATE.rho),
    stripes: discardBy('Gone where fract(4 u) < 0.5.', { op: 'uv0@1', args: {} }),
    stripe_mat: material({ base_color: [0.8, 0.8, 0.8, 1], roughness: 1, specular_level: 0, op: 'stripes' }),
    floor: box([6, 3, 0.1], [1, 0, -0.05], { material: 'grey' }),
    stripe_plate: meshItem(plate.sha, [0, 0, 1], { material: 'stripe_mat' }),
    sun: sun(Math.PI, [0, 0, 0]),
  };
  if (withScreenPlate) {
    items['screen'] = discardBy('Gone where fract(4 × screen_uv.x) < 0.5.', { op: 'screen_uv@1', args: {} });
    items['screen_mat'] = material({ base_color: [0.8, 0.8, 0.8, 1], roughness: 1, specular_level: 0, op: 'screen' });
    items['screen_plate'] = meshItem(plate.sha, [2.5, 0, 1], { material: 'screen_mat' });
  }
  const name = withScreenPlate ? 'two-plates' : 'stripe-plate';
  const doc = sceneDoc(name, size, items, {
    light_policy: { rays: 'auto', effects: ['shadows'] },
    assets: meshAssets(withScreenPlate ? { stripe_plate: plate.sha, screen_plate: plate.sha } : { stripe_plate: plate.sha }),
  });
  return { doc: writeJson(out, `${name}-${size.join('x')}`, doc), assets: { [plate.sha]: plate.path } };
}
