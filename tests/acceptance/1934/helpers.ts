import { runGpu, runTraced, type JsonObject, type Picture, type Planted as PlantedOf2773 } from '../2773/helpers.ts';
import { PLATES, PLATE_SIZE, VIEW_WIDTH, type Angle, type Plate } from './fixtures.ts';

export const AC = {
  1: 'AC1 #1934.cd4cf542',
  2: 'AC2 #1934.658bb043',
  3: 'AC3 #1934.42890278',
  4: 'AC4 #1934.3a096386',
  5: 'AC5 #1934.68cd7479',
  6: 'AC6 #1934.6cd0be51',
} as const;
export type Planted = 'emission_outside_coat' | 'emission_under_full_coat' | 'emission_target_undimmed' | 'final_emission_outside_coat' | 'emission_dimmed_without_coat';
const named = (planted?: Planted): PlantedOf2773 | undefined => planted as string | undefined as PlantedOf2773 | undefined;

export const runRaster = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] => runGpu(bin, out, calls, named(planted));
export const runWithRays = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] => runTraced(bin, out, calls, named(planted));

const PX_PER_M = PLATE_SIZE[0] / VIEW_WIDTH;
const HALF_REGION = 0.4 * PX_PER_M;
export function plateMean(picture: Pick<Picture, 'at'>, plate: Plate, angle: Angle): number {
  const [across, down] = [PLATE_SIZE[0] / 2 + PLATES[plate] * PX_PER_M, PLATE_SIZE[1] / 2];
  const halfDown = HALF_REGION * Math.cos((angle * Math.PI) / 180);
  let sum = 0; let count = 0;
  for (let y = Math.ceil(down - halfDown); y < Math.floor(down + halfDown); y++) {
    for (let x = Math.ceil(across - HALF_REGION); x < Math.floor(across + HALF_REGION); x++) for (let c = 0; c < 3; c++) { sum += picture.at(x, y, c); count++; }
  }
  return sum / count;
}
export const shareOfTwin = (picture: Pick<Picture, 'at'>, angle: Angle): number => plateMean(picture, 'lacquered_glow', angle) / plateMean(picture, 'bare_glow', angle);
