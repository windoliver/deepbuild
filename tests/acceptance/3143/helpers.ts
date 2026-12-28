import { finalCall, linearOf, runTraced, type Drawn, type JsonObject, type Picture, type Planted as PlantedOf2773 } from '../2773/helpers.ts';
import { paneAndGlowingDisk } from './fixtures.ts';

export const AC = {
  1: 'AC1 #3143.021cca23',
  2: 'AC2 #3143.2c2aa19d',
  3: 'AC3 #3143.74b10a80',
  4: 'AC4 #3143.ddfa3d29',
} as const;
export type Planted =
  | 'final_refracts_round' | 'final_ignores_rotation' | 'final_stretches_reflection_only' | 'final_stretches_refraction_only' | 'final_round_highlight';
const SAMPLES = 4096;

export function runPlanted(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  return runTraced(bin, out, calls, planted as string | undefined as PlantedOf2773 | undefined);
}

export interface Glow { u: number; v: number; long: number; short: number; angle: number }
export function glowOf(picture: Picture): Glow {
  let [sum, x1, y1, xx, yy, xy] = [0, 0, 0, 0, 0, 0];
  for (let row = 0; row < picture.height; row++) {
    for (let column = 0; column < picture.width; column++) {
      const light = 0.2126 * picture.at(column, row, 0) + 0.7152 * picture.at(column, row, 1) + 0.0722 * picture.at(column, row, 2);
      const [x, y] = [column + 0.5 - picture.width / 2, picture.height / 2 - row - 0.5];
      sum += light; x1 += light * x; y1 += light * y; xx += light * x * x; yy += light * y * y; xy += light * x * y;
    }
  }
  const [uu, vv, uv] = [xx / sum - (x1 / sum) ** 2, yy / sum - (y1 / sum) ** 2, xy / sum - (x1 * y1) / sum ** 2];
  const [middle, apart] = [(uu + vv) / 2, Math.hypot((uu - vv) / 2, uv)];
  return { u: Math.sqrt(uu), v: Math.sqrt(vv), long: Math.sqrt(middle + apart), short: Math.sqrt(middle - apart), angle: (Math.atan2(2 * uv, uu - vv) * 90) / Math.PI };
}
export function glowsOf(bin: string, out: string, scenes: Drawn[], planted?: Planted): Glow[] {
  const replies = runPlanted(bin, out, scenes.map((scene) => finalCall(scene, { samples: SAMPLES })), planted);
  return replies.map((reply, k) => glowOf(linearOf(out, reply, scenes[k]!.size, `final ${k + 1} of the pane`)));
}

export const px = (spread: number): string => `${spread.toFixed(1)} px`;
export const spreadsOf = (glow: Glow): string => `pane spreads its glow ${px(glow.u)} along u and ${px(glow.v)} along v`;
export const agree = (share: number, a: number, b: number): boolean => Math.abs(a / b - 1) <= share;

export function stretchOfTheRefraction(bin: string, out: string, planted?: Planted): { brushed: Glow; failures: string[] } {
  const [brushed, plain] = glowsOf(bin, out, [0.5, 0].map((strength) => paneAndGlowingDisk(out, 'thin_wall', { strength })), planted) as [Glow, Glow];
  return {
    brushed,
    failures: [
      ...(brushed.u >= 2 * brushed.v ? [] : [`at strength 0.5 the ${spreadsOf(brushed)}, ${(brushed.u / brushed.v).toFixed(3)} times as wide and not 2`]),
      ...(agree(0.05, plain.u, plain.v) ? [] : [`at strength 0 the ${spreadsOf(plain)}, more than 5% apart`]),
    ],
  };
}
