import {
  idsOf, linearOf, realtimeCall, runTraced, writeJson, type Drawn, type Ids, type JsonObject, type Picture, type Planted as PlantedOf2773, type Size,
} from '../2773/helpers.ts';
import { ball, camera, material, sessionDoc } from '../428/helpers.ts';
import { lum, type V3 } from '../428/reference.ts';

export const AC = {
  1: 'AC1 #6326.cc7d48b4',
  2: 'AC2 #6326.10e7d9bc',
  3: 'AC3 #6326.7aed1036',
  4: 'AC4 #6326.606dbfcb',
  5: 'AC5 #6326.3896c531',
  6: 'AC6 #6326.3326d844',
} as const;
export const WITHOUT_BOTH = 'final_without_flakes_or_retroreflection';
export const PUBLISHED = 'published_flakes_and_retroreflection';
export type Planted = typeof WITHOUT_BOTH | typeof PUBLISHED;

export interface Scene { name: string; doc: JsonObject; size: Size; samples: number }
export interface BothWays { realtime: Picture; final: Picture; ids: Ids }

const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const drawnFrom = (dir: string, { name, doc, size }: Scene): Drawn => ({ doc: writeJson(dir, slug(name), doc), size, assets: {} });
const finalCall = (drawn: Drawn, samples: number): JsonObject =>
  ({ ...realtimeCall(drawn), export: { frames: 'path_traced', path: { samples, bounces: 8, unbiased: true }, match: { iou: 0, exposure: 100 } } });
const run = (bin: string, dir: string, calls: JsonObject[], planted?: Planted): JsonObject[] =>
  runTraced(bin, dir, calls, planted as string | undefined as PlantedOf2773 | undefined);

export function drawFinals(bin: string, dir: string, scenes: readonly Scene[], planted?: Planted): Picture[] {
  const replies = run(bin, dir, scenes.map((scene) => finalCall(drawnFrom(dir, scene), scene.samples)), planted);
  return scenes.map(({ name, size }, k) => linearOf(dir, replies[k]!, size, `${name}, final`));
}
export function drawBothWays(bin: string, dir: string, scenes: readonly Scene[], planted?: Planted): BothWays[] {
  const replies = run(bin, dir, scenes.flatMap((scene) => {
    const drawn = drawnFrom(dir, scene);
    return [realtimeCall(drawn), finalCall(drawn, scene.samples)];
  }), planted);
  return scenes.map(({ name, size }, k) => {
    const [realtime, final] = [replies[2 * k]!, replies[2 * k + 1]!];
    return { realtime: linearOf(dir, realtime, size, `${name}, real time`), final: linearOf(dir, final, size, `${name}, final`), ids: idsOf(dir, realtime, `${name}, real time`) };
  });
}

export type Pixel = readonly [number, number];
export const luminanceAt = (picture: Picture, [x, y]: Pixel): number => lum([picture.at(x, y, 0), picture.at(x, y, 1), picture.at(x, y, 2)]);
export const meanOver = (picture: Picture, pixels: readonly Pixel[]): number => pixels.reduce((sum, pixel) => sum + luminanceAt(picture, pixel), 0) / pixels.length;
export const within = (read: number, expected: number, share: number): boolean => Math.abs(read - expected) <= share * expected;

export function pixelsInside(ids: Ids, [width, height]: Size, item: string): Pixel[] {
  const pixels: Pixel[] = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    if ([[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dy]) => ids(x + dx!, y + dy!) === item)) pixels.push([x, y]);
  }
  return pixels;
}

export const EYE: V3 = [0, 0, 1.6];
export const WHITE: JsonObject = { base_color: [1, 1, 1, 1] };
export const whiteFlakes = (weight: number): JsonObject => ({ flakes: { weight, size: 0.01, color: [1, 1, 1, 1] }, coat_roughness: 0.3 });
export function ballScene(name: string, params: JsonObject, light: Record<string, JsonObject>, across: number, samples: number): Scene {
  const size: Size = [across, across];
  return { name, size, samples, doc: sessionDoc(slug(name), size, { cam: camera(EYE, [0, 0, 0], 20), ...light, surface: material(params), ball: ball(0.25, [0, 0, 0], 'surface') }) };
}
