import { type JsonObject, type Pinhole, type Rgba, type V3, luxAt } from '../448/helpers.ts';

export const sceneLuxAt = (img: Rgba, cam: Pinhole, p: V3, rho: number): V3 => luxAt(img, cam, p, rho, 1);
export const sphereOfRadius = (radius: number, pos: V3, extra: JsonObject = {}): JsonObject =>
  ({ kind: 'mark.sphere@1', params: { size: [2 * radius, 2 * radius, 2 * radius] }, at: { pos }, ...extra });
