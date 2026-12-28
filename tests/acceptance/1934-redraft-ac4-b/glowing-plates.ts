import { DARK_SKY, box, material, ortho, sceneDoc, type JsonObject, type Size } from '../178/helpers.ts';
import { writeJson, type Drawn } from '../2773/helpers.ts';

export const COATED = 'coated_plate';
export const BARE = 'bare_plate';
const SIZE: Size = [512, 512];
const VIEW_WIDTH = 2.4;
const THIN = 0.002;

const whiteGlowUnder = (coat: number): JsonObject =>
  material({ base_color: [0, 0, 0, 1], metallic: 0, specular_level: 0, emission: [1, 1, 1, 1], emission_strength: 1, coat });
const plate = (x: number, angle: number, mat: string): JsonObject =>
  ({ ...box([1, 1, THIN], [x, 0, 0], mat), at: { pos: [x, 0, 0], rot: [angle, 0, 0] } });

export function coatedPlateBesideItsBareTwin(dir: string, angle: number): Drawn {
  const name = `glowing-plates-${angle}`;
  const doc = sceneDoc(name, SIZE, {
    cam: ortho([0, 0, 2], [0, 0, 0], VIEW_WIDTH), sky: DARK_SKY, coated_glow: whiteGlowUnder(1), bare_glow: whiteGlowUnder(0),
    [COATED]: plate(-0.55, angle, 'coated_glow'), [BARE]: plate(0.55, angle, 'bare_glow'),
  });
  return { doc: writeJson(dir, name, doc), size: SIZE, assets: {} };
}
