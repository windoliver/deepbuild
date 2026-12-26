import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu } from '../2773/helpers.ts';
import { DARK_SKY, box, camera, material, pointLight, sessionDoc } from '../428/helpers.ts';
import { LOBES, add, brdfCos, dot, lum, pixelRay, rotate, scale, sub, unit, type Lobes, type Pinhole, type V3 } from '../428/reference.ts';
import { AC, WHITE, WITHOUT_BOTH, drawFinals, meanOver, within, type Pixel, type Planted, type Scene } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const CAM: Pinhole = { position: [0, 0, 3], target: [0, 0, 0], fov: 30, size: [320, 320] };
const POWER = 36 * Math.PI;
const ANGLES = [0, 20, 40, 60];
const CENTRE: Pixel[] = [[159, 159], [160, 159], [159, 160], [160, 160]];
const METAL: Lobes = { ...LOBES, base: [1, 1, 1], metallic: 1, roughness: 0.3 };

const panelTurned = (angle: number): Scene => ({
  name: `turned ${angle}`, size: CAM.size, samples: 64,
  doc: sessionDoc(`retro-${angle}`, CAM.size, {
    cam: camera(CAM.position, CAM.target, CAM.fov), sky: DARK_SKY, lamp: pointLight(POWER, CAM.position),
    retro_100: material({ ...WHITE, metallic: 1, roughness: 0.3, retroreflection: 1 }), panel: box([1, 1, 0.01], [0, 0, 0], 'retro_100', [0, angle, 0]),
  }),
});
function referenceAt(angle: number): number {
  const turned = (v: V3): V3 => rotate([0, angle, 0], v);
  const n = turned([0, 0, 1]);
  const lit = CENTRE.map(([x, y]) => {
    const ray = pixelRay(CAM, x, y);
    const point = add(CAM.position, scale(ray, dot(sub(scale(n, 0.005), CAM.position), n) / dot(ray, n)));
    const back = sub(CAM.position, point);
    return (lum(brdfCos(METAL, { n, t: turned([1, 0, 0]), b: [0, 1, 0] }, unit(back), unit(back), 1)) * POWER) / (4 * Math.PI) / dot(back, back);
  });
  return lit.reduce((sum, l) => sum + l, 0) / lit.length;
}

interface Reading { angle: number; read: number; reference: number }
const readings = (planted?: Planted): Reading[] =>
  drawFinals(bin(), dir(), ANGLES.map(panelTurned), planted).map((final, k) => ({ angle: ANGLES[k]!, read: meanOver(final, CENTRE), reference: referenceAt(ANGLES[k]!) }));
const offReference = (read: readonly Reading[]): string[] =>
  read.flatMap(({ angle, read: got, reference }) => (within(got, reference, 0.01) ? [] : [`retro_100: turned ${angle}°, its centre reads ${fmt(got)} in a final, the CPU reference ${fmt(reference)}`]));

describe('a retroreflective panel in a final', () => {
  it(`${AC[2]} #428's white metal panel of roughness 0.3 and retroreflection 1, lit from the camera, reads in a final within 1% of the CPU reference at 0°, 20°, 40° and 60°`, () => {
    none(offReference(readings()), "the panel's centre against the CPU reference");
  }, TIMEOUT);

  it(`${AC[2]} planted ${WITHOUT_BOTH} reads under 1% of the reference at 40° and fails, naming the material`, () => {
    const read = readings(WITHOUT_BOTH);
    const at40 = read.find(({ angle }) => angle === 40)!;
    expect(at40.read / at40.reference, 'the share of the reference read at 40°').toBeLessThan(0.01);
    failsNaming(offReference(read), 'retro_100: turned 40°', `planted ${WITHOUT_BOTH}`);
  }, TIMEOUT);
});
