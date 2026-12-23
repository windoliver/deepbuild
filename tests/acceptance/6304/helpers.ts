import type { Drawn, JsonObject, Picture } from '../2773/helpers.ts';
import { realtimeAndFinal as drawnBothWays, runPlanted as runNamed, type Planted as PlantedOf6284 } from '../6284/helpers.ts';

export { squareMean, within } from '../6284/helpers.ts';
export const AC = {
  1: 'AC1 #6304.74a1de12',
  2: 'AC2 #6304.86340116',
} as const;
export type Planted = 'final_takes_sheet_for_solid' | 'final_glass_ignores_base_color';
const named = (planted?: Planted): PlantedOf6284 | undefined => planted as string | undefined as PlantedOf6284 | undefined;

export const runPlanted = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] => runNamed(bin, out, calls, named(planted));
export const realtimeAndFinal = (bin: string, out: string, drawn: Drawn, what: string, planted?: Planted): [Picture, Picture] => drawnBothWays(bin, out, drawn, what, named(planted));
