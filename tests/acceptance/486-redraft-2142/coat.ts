import { DARK_SKY, box, camera, material, materialOperator, sessionDoc, step, sun, within, type Drawing, type Frame, type JsonObject, type Size } from './helpers.ts';
import {
  angleBetween, baseRedLessGreen, coatRadiance, deg, halfVector, hitOnTop, peakDirection, rayAt, scale, tiltedToward, towardSun, unit,
  type CoatPlate, type Pinhole, type V3, type Weighted,
} from './reference.ts';

export const COAT = {
  size: [800, 800] as Size,
  cam: { position: [-1.2, 1.4, 0] as V3, target: [-0.2, 0, 0] as V3, fov: 50 },
  plate: { id: 'plate', size: [3, 0.02, 3] as V3 },
  sunRot: [-45, 90, 0] as V3,
  tilt: (Math.atan(0.2) * 180) / Math.PI,
  baseRoughness: 0.3,
  coatRoughness: 0.2,
  share: 0.5,
  tolerance: 0.5,
  inset: 0.05,
};
export const COAT_OP = 'coat_tilt';
export const coatPinhole = (): Pinhole => ({ ...COAT.cam, size: COAT.size });
export const UP: V3 = [0, 1, 0];
export const TOWARD_MINUS_V: V3 = [1, 0, 0];
export const COAT_NORMAL_TANGENT: V3 = unit([0, 0.2, 1]);
export const toSun = (): V3 => towardSun(COAT.sunRot);
export const tiltedCoat = (): V3 => tiltedToward(UP, TOWARD_MINUS_V, COAT.tilt);

export const coatOperator = (): JsonObject => materialOperator(
  'The coat\'s own normal, tilted 11.31° toward −v in tangent space.',
  { cn: step('const@1', { value: COAT_NORMAL_TANGENT, type: 'vec3' }) },
  { coat_normal: 'cn' },
);
export function coatDoc(name: string): JsonObject {
  return sessionDoc(name, COAT.size, {
    cam: camera(COAT.cam.position, COAT.cam.target, COAT.cam.fov), sky: DARK_SKY, sun: sun(COAT.sunRot),
    [COAT_OP]: coatOperator(),
    lacquer: material({ base_color: [1, 0, 0, 1], metallic: 1, roughness: COAT.baseRoughness, coat: 1, coat_roughness: COAT.coatRoughness }, COAT_OP),
    [COAT.plate.id]: box(COAT.plate.size, [0, 0, 0], 'lacquer'),
  });
}
export const coatDrawing = (): Drawing => ({ name: 'coat-normal', doc: coatDoc('coat-normal'), size: COAT.size });

export function platePixels(frame: Frame): [number, number][] {
  const cam = coatPinhole();
  const face = { centre: [0, COAT.plate.size[1] / 2, 0] as V3, half: [COAT.plate.size[0] / 2, COAT.plate.size[2] / 2] as [number, number] };
  const out: [number, number][] = [];
  for (let y = 0; y < COAT.size[1]; y++) for (let x = 0; x < COAT.size[0]; x++) {
    if (hitOnTop(cam, face, x, y, COAT.inset) && within(frame.ids, COAT.plate.id, x, y, 1)) out.push([x, y]);
  }
  return out;
}

export interface Peaks { coat: V3; base: V3; coatCount: number; baseCount: number }
export function peaksOf(pixels: [number, number][], coatAt: (x: number, y: number) => number, baseAt: (x: number, y: number) => number): Peaks {
  const cam = coatPinhole();
  const l = toSun();
  const coat: Weighted[] = []; const base: Weighted[] = [];
  for (const [x, y] of pixels) {
    const h = halfVector(l, scale(rayAt(cam, x + 0.5, y + 0.5), -1));
    coat.push({ v: h, weight: coatAt(x, y) });
    base.push({ v: h, weight: baseAt(x, y) });
  }
  const c = peakDirection(coat, COAT.share); const b = peakDirection(base, COAT.share);
  return { coat: c.direction, base: b.direction, coatCount: c.count, baseCount: b.count };
}
export function drawnPeaks(frame: Frame, pixels: [number, number][]): Peaks {
  return peaksOf(pixels, (x, y) => frame.linear.at(x, y)[1], (x, y) => frame.linear.at(x, y)[0] - frame.linear.at(x, y)[1]);
}
export function referencePeaks(pixels: [number, number][]): Peaks {
  const cam = coatPinhole();
  const l = toSun();
  const plate: CoatPlate = { plateNormal: UP, coatNormal: tiltedCoat(), baseNormal: UP, baseRoughness: COAT.baseRoughness, coatRoughness: COAT.coatRoughness, coat: 1 };
  const v = (x: number, y: number): V3 => scale(rayAt(cam, x + 0.5, y + 0.5), -1);
  return peaksOf(pixels, (x, y) => coatRadiance(plate, l, v(x, y)), (x, y) => baseRedLessGreen(plate, l, v(x, y)));
}

const towardMinusV = (h: V3): number => deg(Math.atan2(h[0], h[1]));
export function coatFailures(frame: Frame): string[] {
  const pixels = platePixels(frame);
  if (pixels.length < 1000) return [`${COAT_OP}: only ${pixels.length} pixels show the plate's top`];
  const got = drawnPeaks(frame, pixels);
  const want = referencePeaks(pixels);
  const failures: string[] = [];
  const lobes: [string, V3, V3][] = [['coat', got.coat, want.coat], ['base', got.base, want.base]];
  for (const [lobe, g, w] of lobes) {
    const off = angleBetween(g, w);
    if (!(off <= COAT.tolerance)) {
      failures.push(`${COAT_OP}: the ${lobe} lobe's specular peak faces a half-vector tilted ${towardMinusV(g).toFixed(2)}° toward −v from the plate's normal, ${off.toFixed(2)}° from the CPU reference's ${towardMinusV(w).toFixed(2)}°`);
    }
  }
  return failures;
}
export const tiltOf = (h: V3): number => towardMinusV(h);
