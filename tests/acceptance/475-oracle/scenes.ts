import { DARK_SKY, WHITE_AMBIENT_SKY, box, look, material, matte, orthoDown, sceneDoc, type JsonObject } from '../475/helpers.ts';
import type { Box, OrthoView, RectLight } from '../475/reference.ts';

const PANEL_POWER = 30;
export const SHADOW = {
  rho: 0.7,
  foot: 0.5,
  heights: { low: 0.05, high: 0.3 },
  light: { centre: [0, 0, 2], size: [0.3, 0.3], radiance: PANEL_POWER / (Math.PI * 0.3 * 0.3) } as RectLight,
  view: { target: [0.31, 0, 0], width: 0.14, size: [280, 140] } as OrthoView,
  look: look({ exportSamples: 256 }),
};
export function shadowDoc(h: number): JsonObject {
  return sceneDoc(`oracle-rect-${h}`, SHADOW.view.size, {
    cam: orthoDown(SHADOW.view.target, SHADOW.view.width, 1), sky: DARK_SKY,
    floor_mat: matte(SHADOW.rho), black: material({ base_color: [0, 0, 0, 1], roughness: 1, specular_level: 0 }),
    floor: box([4, 4, 0.1], [0, 0, -0.05], { material: 'floor_mat' }),
    block: box([SHADOW.foot, SHADOW.foot, h], [0, 0, h / 2], { material: 'black' }),
    panel: {
      kind: 'light.area@1', params: { power: PANEL_POWER, color: [1, 1, 1], shape: 'rect', size: SHADOW.light.size, shadow: true, range: 100 },
      at: { pos: SHADOW.light.centre, rot: [0, 0, 0] },
    },
  }, { light_policy: { rays: 'auto', effects: ['shadows'], per_sample: { shadow: 4 } } });
}

export const OCCLUSION = {
  reach: 1,
  floor: 10,
  box: { centre: [0, 0, 0.25], size: [0.6, 1, 0.5] } as Box,
  view: { target: [1.4, 0, 0], width: 2.4, size: [960, 480] } as OrthoView,
  height: 3,
  band: [0.45, 0.55] as [number, number],
  look: look({ exportSamples: 256, ao: true }),
};
export function occlusionDoc(): JsonObject {
  return sceneDoc('oracle-ao-foot', OCCLUSION.view.size, {
    cam: orthoDown(OCCLUSION.view.target, OCCLUSION.view.width, OCCLUSION.height), sky: WHITE_AMBIENT_SKY, grey: matte(0.8),
    floor: box([OCCLUSION.floor, OCCLUSION.floor, 0.1], [0, 0, -0.05], { material: 'grey' }),
    block: box(OCCLUSION.box.size, OCCLUSION.box.centre, { material: 'grey' }),
  }, { light_policy: { rays: 'auto', effects: ['ao'], ao: { length: OCCLUSION.reach }, per_sample: { ao: 4 } } });
}
