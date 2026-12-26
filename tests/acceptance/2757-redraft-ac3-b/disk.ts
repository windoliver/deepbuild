export type Size = [number, number];
export type Point = [number, number];
export interface Plane { size: Size; light: Float64Array }

export const radians = (degrees: number): number => (degrees * Math.PI) / 180;

export const FRAME: Size = [1920, 1080];
export const FOV = 96;
export const OFF_AXIS = 45;
export const SPOKE = 25;
export const PLACED_WITHIN_PX = 2;
export const AXES_WITHIN = 0.02;
export const DISK_PX = 80;

const stereographicFocal = FRAME[0] / 2 / (2 * Math.tan(radians(FOV) / 4));
export const EXPECTED_RADIUS_PX = 2 * stereographicFocal * Math.tan(radians(OFF_AXIS) / 2);

export interface Disk { pixels: number; centre: Point; long: number; short: number; along: number; across: number }

function diskOf(plane: Plane, pixels: readonly number[], spoke: number): Disk {
  const [w] = plane.size;
  const at = (p: number): Point => [(p % w) + 0.5, Math.floor(p / w) + 0.5];
  const mean = (of: (at: Point) => number): number => pixels.reduce((sum, p) => sum + of(at(p)), 0) / pixels.length;
  const centre: Point = [mean(([x]) => x), mean(([, y]) => y)];
  const spread = (a: 0 | 1, b: 0 | 1): number => mean((q) => (q[a] - centre[a]) * (q[b] - centre[b]));
  const [xx, xy, yy] = [spread(0, 0), spread(0, 1), spread(1, 1)];
  const outward: Point = [Math.cos(radians(spoke)), -Math.sin(radians(spoke))];
  const towards = ([x, y]: Point): number => xx * x * x + 2 * xy * x * y + yy * y * y;
  const [middle, apart] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)];
  const axis = (variance: number): number => 4 * Math.sqrt(Math.max(variance, 0));
  return {
    pixels: pixels.length, centre, long: axis(middle + apart), short: axis(middle - apart),
    along: axis(towards(outward)), across: axis(towards([-outward[1], outward[0]])),
  };
}

const litPixels = (plane: Plane): number[] => [...plane.light.keys()].filter((p) => plane.light[p]! > 0);

export function brightestDisk(plane: Plane, spoke: number, width: number = DISK_PX): Disk {
  const held = Math.round((Math.PI * width * width) / 4);
  return diskOf(plane, litPixels(plane).sort((a, b) => plane.light[b]! - plane.light[a]!).slice(0, held), spoke);
}

export interface Expected { size: Size; spoke: number; radius: number }
export const THROUGH_THE_LENS: Expected = { size: FRAME, spoke: SPOKE, radius: EXPECTED_RADIUS_PX };

const px = (v: number): string => `${v.toFixed(2)} px`;
export function told(disk: Disk): string {
  return `${disk.pixels} pixels centred at (${disk.centre.map((v) => v.toFixed(2)).join(', ')}), ${px(disk.long)} by ${px(disk.short)} on its own axes, ${px(disk.along)} along its spoke and ${px(disk.across)} across it`;
}

export function bloomFailures(bloomed: Plane, unbloomed: Plane, expected: Expected = THROUGH_THE_LENS): string[] {
  const held = Math.round((Math.PI * DISK_PX * DISK_PX) / 4);
  const source = litPixels(unbloomed).length;
  if (source === 0) return ['the light 45° off the axis draws no pixel with bloom off'];
  if (source > held / 10) return [`with bloom off the light covers ${source} pixels, over a tenth of the ${held} its bloom is read on`];
  const disk = brightestDisk(bloomed, expected.spoke);
  if (disk.pixels < held) return [`the bloom pass lights ${disk.pixels} pixels about the light, under the ${held} its disk is read on`];
  const place: Point = [
    expected.size[0] / 2 + expected.radius * Math.cos(radians(expected.spoke)),
    expected.size[1] / 2 - expected.radius * Math.sin(radians(expected.spoke)),
  ];
  const off = Math.hypot(disk.centre[0] - place[0], disk.centre[1] - place[1]);
  return [
    ...(off <= PLACED_WITHIN_PX ? [] : [`the bloom's disk is centred ${px(off)} from (${place.map((v) => v.toFixed(2)).join(', ')}), where a light 45° off the axis draws ${px(expected.radius)} from the frame's centre: ${told(disk)}`]),
    ...(disk.long <= disk.short * (1 + AXES_WITHIN) ? [] : [`the bloom pass doesn't draw a round disk on the mapped frame: its long axis is ${(disk.long / disk.short).toFixed(3)} times its short one, and it is ${(disk.across / disk.along).toFixed(3)} times as long across its spoke as along it: ${told(disk)}`]),
  ];
}
