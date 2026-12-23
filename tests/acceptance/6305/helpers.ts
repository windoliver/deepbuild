import type { Drawn, JsonObject, Picture } from '../2773/helpers.ts';
import { realtimeAndFinal as drawnBothWays, runPlanted as runNamed, type Planted as PlantedOf6284 } from '../6284/helpers.ts';

export { squareMean, within } from '../6284/helpers.ts';
export const AC = {
  1: 'AC1 #6305.9b51e12e',
  2: 'AC2 #6305.796ed1f4',
  3: 'AC3 #6305.3d35a1b5',
} as const;
export type Planted = 'final_lights_every_sun_from_the_first' | 'final_light_1ev_bright';
const named = (planted?: Planted): PlantedOf6284 | undefined => planted as string | undefined as PlantedOf6284 | undefined;

export const runPlanted = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] => runNamed(bin, out, calls, named(planted));
export const realtimeAndFinal = (bin: string, out: string, drawn: Drawn, what: string, planted?: Planted): [Picture, Picture] => drawnBothWays(bin, out, drawn, what, named(planted));
