import { DOLL, HERO, LAB, obj, type JsonObject } from '../5994/helpers.ts';
import { knockScene } from '../5994-redraft2-ac4/scene.ts';
import { LIVING_MAP } from './joints.ts';

const HALF_TURNED_AWAY = [0, -45, 0];

export function livingScene(files: { person: string; car: string }): JsonObject {
  const scene = structuredClone(knockScene(files));
  const world = obj(obj(scene['worlds'], 'worlds')[LAB], LAB);
  obj(obj(world['ragdolls'], 'ragdolls')[DOLL], DOLL)['map'] = structuredClone(LIVING_MAP);
  obj(obj(obj(scene['items'], 'items')[HERO], HERO)['at'], `${HERO}: at`)['rot'] = HALF_TURNED_AWAY;
  return scene;
}
