import { DARK_SKY, material, ortho, sceneDoc, type JsonObject } from '../178/helpers.ts';
import { writeJson, type Drawn, type Size } from '../2773/helpers.ts';

export const PLATE = 'coated_plate';
export const TWIN = 'uncoated_twin';
const SIZE: Size = [512, 512];
const VIEW_WIDTH = 2.4;
const FROM_THE_MIDDLE = 0.6;

const glowing = (coat: number): JsonObject => material({ base_color: [0, 0, 0, 1], emission: [1, 1, 1], coat });
const plate = (x: number, degrees: number, mat: string): JsonObject =>
  ({ kind: 'mark.box@1', params: { size: [1, 1, 0.002] }, at: { pos: [x, 0, 0], rot: [degrees, 0, 0] }, material: mat });

export function plateBesideItsTwin(dir: string, degrees: number): Drawn {
  const name = `glow-under-a-coat-${degrees}`;
  const doc = sceneDoc(name, SIZE, {
    cam: ortho([0, 0, 2], [0, 0, 0], VIEW_WIDTH), sky: DARK_SKY, coated: glowing(1), uncoated: glowing(0),
    [PLATE]: plate(-FROM_THE_MIDDLE, degrees, 'coated'), [TWIN]: plate(FROM_THE_MIDDLE, degrees, 'uncoated'),
  });
  return { doc: writeJson(dir, name, doc), size: SIZE, assets: {} };
}
