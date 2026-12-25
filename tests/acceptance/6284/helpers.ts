import { finalCall, linearOf, realtimeCall, runTraced, type Drawn, type JsonObject, type Picture, type Planted as BasePlanted } from '../2773/helpers.ts';

export const AC = {
  1: 'AC1 #6284.cea8a61f',
  2: 'AC2 #6284.dae4ec2e',
  3: 'AC3 #6284.7ace76a3',
  4: 'AC4 #6284.2ff6cb8a',
  5: 'AC5 #6284.a795d54e',
} as const;
export type Planted = 'final_glass_ignores_base_color' | 'final_without_pattern' | 'final_round_highlight' | 'specular_without_ms_compensation';

export function runPlanted(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  return runTraced(bin, out, calls, planted as string | undefined as BasePlanted | undefined);
}

export function realtimeAndFinal(bin: string, out: string, drawn: Drawn, what: string, planted?: Planted): [Picture, Picture] {
  const [realtime, final] = runPlanted(bin, out, [realtimeCall(drawn), finalCall(drawn, { samples: 64 })], planted);
  return [linearOf(out, realtime!, drawn.size, `${what} in real time`), linearOf(out, final!, drawn.size, `${what} in a final`)];
}

export function squareMean(picture: Picture, side: number, column: number, row: number, c: number): number {
  let sum = 0;
  for (let y = row * side; y < (row + 1) * side; y++) for (let x = column * side; x < (column + 1) * side; x++) sum += picture.at(x, y, c);
  return sum / side ** 2;
}
export const within = (share: number, read: number, asked: number): boolean => Math.abs(read / asked - 1) <= share;
export const nearlyAlike = (values: readonly number[]): boolean => Math.max(...values) <= 1.01 * Math.min(...values);
