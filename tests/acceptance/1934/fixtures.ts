import { DARK_SKY, ball, box, material, ortho, perspective, sceneDoc, type JsonObject, type Size } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';
import { asItem, coreTarget, passOp } from '../431/helpers.ts';

export const ANGLES = [0, 60, 80] as const;
export type Angle = (typeof ANGLES)[number];
export const PLATE_SIZE: Size = [512, 512];
export const VIEW_WIDTH = 2.4;
export const PLATES = { lacquered_glow: -0.6, bare_glow: 0.6 } as const;
export type Plate = keyof typeof PLATES;
export interface Coat { coat: number; coat_roughness?: number }

const glowing = (coat: Coat): JsonObject => material({ base_color: [0, 0, 0, 1], emission: [1, 1, 1], ...coat });
const plate = (of: Plate, angle: Angle): JsonObject =>
  ({ kind: 'mark.box@1', params: { size: [1, 1, 0.002] }, at: { pos: [PLATES[of], 0, 0], rot: [angle, 0, 0] }, material: of });
const channelsOf = (texture: string, prefix: string): JsonObject =>
  Object.fromEntries(['x', 'y', 'z', 'w'].map((pick) => [`${prefix}_${pick}`, { op: 'split@1', args: { x: texture, pick } }]));
const showsTheEmissionTarget = passOp('emission_alone', { color: coreTarget('color'), emitted: coreTarget('emission') }, {
  px: { op: 'pixel@1', args: {} },
  c: { op: 'load@1', args: { tex: 'color', ixy: 'px' } }, e: { op: 'load@1', args: { tex: 'emitted', ixy: 'px' } },
  ...channelsOf('c', 'c'), ...channelsOf('e', 'e'),
  out: { op: 'compose@1', args: { x: 'e_x', y: 'e_y', z: 'e_z', w: 'c_w' } },
}, 'out');

function plates(dir: string, angle: Angle, coat: Coat, name: string, more: Record<string, JsonObject>, extra: JsonObject): Drawn {
  const id = `${name}_${angle}_coat_${coat.coat}_${coat.coat_roughness ?? 'default'}`.replaceAll('.', '_');
  const doc = sceneDoc(id, PLATE_SIZE, {
    cam: ortho([0, 0, 5], [0, 0, 0], VIEW_WIDTH), sky: DARK_SKY, lacquered_glow: glowing(coat), bare_glow: glowing({ ...coat, coat: 0 }),
    lacquered_plate: plate('lacquered_glow', angle), bare_plate: plate('bare_glow', angle), ...more,
  }, extra);
  return { doc: writeJson(dir, id, doc), size: PLATE_SIZE, assets: {} };
}
export const plateBesideItsTwin = (dir: string, angle: Angle, coat: Coat): Drawn => plates(dir, angle, coat, 'plate', {}, {});
export const emissionTargetOfThePlates = (dir: string, angle: Angle, coat: Coat): Drawn =>
  plates(dir, angle, coat, 'emission_target', { emission_alone: asItem(showsTheEmissionTarget) }, { requires: { modules: { scene3d: '^1', effects: '^1' } } });

export const GALLERY_SIZE: Size = [320, 180];
const KEPT_SURFACES: Record<string, JsonObject> = {
  ember: { base_color: [0.1, 0.1, 0.1, 1], emission: [1, 0.6, 0.2], emission_strength: 4 },
  glowing_velvet: { base_color: [0.2, 0.05, 0.3, 1], roughness: 0.8, sheen: { weight: 1, roughness: 0.4 }, emission: [0.2, 0.4, 1], emission_strength: 0.5 },
  lacquer: { base_color: [0.1, 0.25, 0.8, 1], roughness: 0.5, coat: 1, coat_roughness: 0.05 },
  car_paint: { base_color: [0.4, 0.02, 0.02, 1], coat: 0.5, coat_roughness: 0.3, flakes: { weight: 0.6, size: 0.02, tilt: 15 } },
  lamp_switched_off: { base_color: [0.6, 0.6, 0.6, 1], coat: 1, emission: [1, 1, 1], emission_strength: 0 },
};
const LACQUERED_EMBER: JsonObject = { ...KEPT_SURFACES['ember']!, coat: 1 };
function gallery(id: string, surfaces: Record<string, JsonObject>): JsonObject {
  const balls = Object.entries(surfaces).flatMap(([name, params], k): [string, JsonObject][] =>
    [[name, material(params)], [`${name}_ball`, ball(0.35, [0.8 * k - 0.4 * (Object.keys(surfaces).length - 1), 0.35, 0], name)]]);
  return sceneDoc(id, GALLERY_SIZE, {
    cam: perspective([0, 1.2, 5], [0, 0.3, 0], 50),
    sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.6, 1], low: [0.2, 0.2, 0.2, 1], ambient_top: [0.3, 0.4, 0.6], ambient_low: [0.2, 0.2, 0.2] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-50, 30, 0] } },
    slate: material({ base_color: [0.4, 0.4, 0.4, 1], roughness: 0.7 }), floor: box([8, 0.1, 5], [0, -0.05, 0], 'slate'),
    ...Object.fromEntries(balls),
  });
}
export const bareGlowGallery = gallery('bare_glow_gallery', KEPT_SURFACES);
export const lacqueredGlowGallery = gallery('lacquered_glow_gallery', { ...KEPT_SURFACES, lacquered_ember: LACQUERED_EMBER });
