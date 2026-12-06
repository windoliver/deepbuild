import { describe, it } from 'vitest';
import {
  AC, DARK_SKY, DOWN, type GpuPlanted, type JsonObject, type Pinhole, type V3, area, box, cameraOf, failsNaming, linearOf, matte, none, only,
  requireMetal, runGpu, sessionDoc, useDir, useGpu, view3dCall, writeJson,
} from '../448/helpers.ts';
import { sceneLuxAt } from './helpers.ts';

const ID = AC[7];
const bin = useGpu();
const dir = useDir();
const H = 1;
const POWER = 800;
const FLOOR_CAM: Pinhole = { position: [0.5, 0.5, 2.4], target: [0.5, 0, 0], fov: 60, size: [640, 400] };
const BACK_CAM: Pinhole = { position: [0, 0.3, 2.0], target: [0, 1.5, 0], fov: 50, size: [640, 400] };
const BEHIND: V3 = [0, 1.49, 0];

const cornerFactor = (a: number, b: number): number =>
  (a / Math.sqrt(1 + a * a)) * Math.atan(b / Math.sqrt(1 + a * a)) + (b / Math.sqrt(1 + b * b)) * Math.atan(a / Math.sqrt(1 + b * b));
const corner = (x: number, y: number): number => (Math.sign(x) * Math.sign(y) * cornerFactor(Math.abs(x) / H, Math.abs(y) / H)) / (2 * Math.PI);
function rectLux(px: number, half: number): number {
  const radiance = POWER / (Math.PI * (2 * half) ** 2);
  const [x1, x2, y1, y2] = [-half - px, half - px, -half, half];
  const form = corner(x2, y2) - corner(x1, y2) - corner(x2, y1) + corner(x1, y1);
  return Math.PI * radiance * form;
}
const diskLux = (r: number): number => Math.PI * (POWER / (Math.PI * Math.PI * r * r)) * ((r * r) / (r * r + H * H));

function stage(id: string, cam: Pinhole, shape: 'rect' | 'disk'): JsonObject {
  return sessionDoc(id, cam.size, {
    cam: cameraOf(cam), sky: DARK_SKY, white: matte(1),
    floor: box([6, 0.2, 6], [0, -0.1, 0], { material: 'white' }),
    ceiling: box([3, 0.02, 3], [0, 1.5, 0], { material: 'white' }),
    lamp: area(POWER, [0, H, 0], DOWN, { shape, size: [0.5, 0.5] }),
  });
}

function areaFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const calls = (['rect', 'disk'] as const).flatMap((shape) => [
    view3dCall({ doc: writeJson(out, `${shape}-floor`, stage(`${shape}-floor`, FLOOR_CAM, shape)), size: FLOOR_CAM.size, targets: ['linear'] }),
    view3dCall({ doc: writeJson(out, `${shape}-back`, stage(`${shape}-back`, BACK_CAM, shape)), size: BACK_CAM.size, targets: ['linear'] }),
  ]);
  const img = runGpu(bin(), out, calls, planted).map((r, i) => linearOf(out, only(r, `area call ${i}`), [640, 400], `area call ${i}`));
  const failures: string[] = [];
  const check = (got: number, want: number, what: string): void => {
    if (!(Math.abs(got - want) <= 0.02 * want)) failures.push(`${what} reads ${got.toFixed(2)} lx, not ${want.toFixed(2)} within 2%`);
  };
  check(sceneLuxAt(img[0]!, FLOOR_CAM, [0, 0, 0], 1)[1], rectLux(0, 0.25), 'the rect light: the floor at its centre');
  check(sceneLuxAt(img[0]!, FLOOR_CAM, [0.5, 0, 0], 1)[1], rectLux(0.5, 0.25), 'the rect light: the floor 0.5 m off axis');
  check(sceneLuxAt(img[0]!, FLOOR_CAM, [1, 0, 0], 1)[1], rectLux(1, 0.25), 'the rect light: the floor 1 m off axis');
  check(sceneLuxAt(img[2]!, FLOOR_CAM, [0, 0, 0], 1)[1], diskLux(0.25), 'the disk light: the floor on its axis');
  for (const [k, shape] of [[1, 'rect'], [3, 'disk']] as const) {
    const back = sceneLuxAt(img[k]!, BACK_CAM, BEHIND, 1);
    if (back.some((v) => Math.abs(v) > 0.5)) failures.push(`the ${shape} light: a point behind its plane reads ${back.map((v) => v.toFixed(2)).join(', ')} lx, not 0`);
  }
  return failures;
}

describe(`${ID} a rect and a disk area light meet their closed-form illuminance, read from the scene-referred linear target`, () => {
  it(`${ID} a 0.5 m rect light of 800 lm 1 m up gives 235.1 lx under its centre and its closed forms 0.5 m and 1 m off axis within 2%, a 0.25 m disk 239.7 lx on its axis, and 0 lx behind either`, () => {
    requireMetal();
    none(areaFailures(), 'the area lights');
  }, 3_600_000);

  it(`${ID} a rect light shaded as a point of the same flux reads 254.6 lx at the centre and fails`, () => {
    requireMetal();
    failsNaming(areaFailures('area_light_as_point'), ['the rect light: the floor at its centre reads'], '--planted area_light_as_point');
  }, 3_600_000);
});
