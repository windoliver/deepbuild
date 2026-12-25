export type Size = [number, number];
export type Point = [number, number];
export interface Light { size: Size; at: Float64Array }
export interface Shape { center: Point; long: number; short: number; acrossOverAlong: number; atEdge: number }

const DISK_TOLERANCE = 0.02;
const CENTROID_TOLERANCE_PX = 1;
const EDGE_SHARE_LIMIT = 1e-3;

export function shapeOf({ size, at }: Light): Shape {
  const everyPixel = (visit: (value: number, x: number, y: number) => void): void => {
    for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) visit(at[y * size[0] + x]!, x + 0.5, y + 0.5);
  };
  let total = 0; let edge = 0; let sumX = 0; let sumY = 0;
  everyPixel((v, x, y) => {
    total += v; sumX += v * x; sumY += v * y;
    if (x < 1 || y < 1 || x > size[0] - 1 || y > size[1] - 1) edge += v;
  });
  const center: Point = [sumX / total, sumY / total];
  let xx = 0; let xy = 0; let yy = 0;
  everyPixel((v, x, y) => {
    const dx = x - center[0]; const dy = y - center[1];
    xx += (v * dx * dx) / total; xy += (v * dx * dy) / total; yy += (v * dy * dy) / total;
  });
  const mean = (xx + yy) / 2; const half = Math.hypot((xx - yy) / 2, xy);
  const spoke: Point = [center[0] - size[0] / 2, center[1] - size[1] / 2];
  const [ux, uy] = spoke.map((d) => d / Math.hypot(...spoke)) as Point;
  const along = xx * ux * ux + 2 * xy * ux * uy + yy * uy * uy;
  return { center, long: Math.sqrt(mean + half), short: Math.sqrt(mean - half), acrossOverAlong: Math.sqrt((xx + yy - along) / along), atEdge: edge / total };
}

export function notADisk({ long, short, acrossOverAlong, atEdge }: Shape, pass: string): string[] {
  return [
    ...(atEdge <= EDGE_SHARE_LIMIT ? [] : [`${atEdge} of the light that ${pass} adds lies on the frame's edge, so its shape can't be read`]),
    ...(long / short <= 1 + DISK_TOLERANCE ? [] : [
      `the pass ${pass} blooms the light ${acrossOverAlong.toFixed(3)} times as long across its spoke as along it: its axes, ${long.toFixed(2)} and ${short.toFixed(2)} px, are ${((long / short - 1) * 100).toFixed(1)}% apart`,
    ]),
  ];
}
export function notCentredAt({ center }: Shape, place: Point, what: string): string[] {
  const off = Math.hypot(center[0] - place[0], center[1] - place[1]);
  return off <= CENTROID_TOLERANCE_PX ? [] : [`${what} is centred at ${center.map((v) => v.toFixed(1)).join(', ')}, ${off.toFixed(1)} px from ${place.map((v) => v.toFixed(1)).join(', ')}`];
}
