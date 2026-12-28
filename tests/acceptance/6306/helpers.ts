import type { Drawn, JsonObject, Picture } from '../2773/helpers.ts';
import { realtimeAndFinal as drawnBothWays, runPlanted as runNamed, squareMean, type Planted as PlantedOf6284 } from '../6284/helpers.ts';
import { BALL_SIZE } from './fixtures.ts';

export { within } from '../6284/helpers.ts';
export const AC = {
  1: 'AC1 #6306.8e5cb498',
  2: 'AC2 #6306.3162ad65',
  3: 'AC3 #6306.27989016',
} as const;
export type Planted = 'compensates_stretched_as_round' | 'compensates_environment_only';
const named = (planted?: Planted): PlantedOf6284 | undefined => planted as string | undefined as PlantedOf6284 | undefined;

export const runPlanted = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] => runNamed(bin, out, calls, named(planted));
export const realtimeAndFinal = (bin: string, out: string, drawn: Drawn, what: string, planted?: Planted): [Picture, Picture] => drawnBothWays(bin, out, drawn, what, named(planted));
export const ballMean = (picture: Picture): number => squareMean(picture, BALL_SIZE[0], 0, 0, 0);
