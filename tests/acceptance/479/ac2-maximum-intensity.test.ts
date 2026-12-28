import { describe, it } from 'vitest';
import {
  AC, type GpuPlanted, type Grid, type JsonObject, type V3, assetsOf, camera, failsNaming, finalCodeAt, none, offBy, oklabRampCode, only,
  requireMetal, runGpu, TWO_CUBE_SIZE as SIZE, twoCubeDoc, twoCubes, useDir, useGpu, view3dCall, writeJson,
} from './helpers.ts';

const ID = AC[2];
const bin = useGpu();
const dir = useDir();
const CENTRE: [number, number] = [100, 100];
const BESIDE: [number, number] = [114, 100];

const ALONG = camera([0, 0, -2], [0, 0, 0], 30);
const CLOSE = camera([0, 0, -0.5], [0, 0, 0], 60);

function maxFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const ahead = twoCubes(out, 200, 100);
  const swapped = twoCubes(out, 100, 200);
  const cases: { label: string; grid: Grid; steps: number; cam: JsonObject; px: [number, number]; value: number }[] = [
    { label: '200 in front, 96 steps', grid: ahead, steps: 96, cam: ALONG, px: CENTRE, value: 200 },
    { label: '200 in front, 192 steps', grid: ahead, steps: 192, cam: ALONG, px: CENTRE, value: 200 },
    { label: 'swapped, 96 steps', grid: swapped, steps: 96, cam: ALONG, px: CENTRE, value: 200 },
    { label: 'swapped, 192 steps', grid: swapped, steps: 192, cam: ALONG, px: CENTRE, value: 200 },
    { label: 'swapped, perspective, beside the 200 cube', grid: swapped, steps: 96, cam: CLOSE, px: BESIDE, value: 100 },
  ];
  const replies = runGpu(bin(), out, cases.map((c, i) =>
    view3dCall({ doc: writeJson(out, `case-${i}`, twoCubeDoc(c.grid, c.steps, c.cam)), size: SIZE, assets: assetsOf(ahead, swapped), targets: ['final'] })), planted);
  const failures: string[] = [];
  cases.forEach((c, i) => {
    const got: V3 = finalCodeAt(out, only(replies[i]!, c.label), SIZE, c.px[0], c.px[1], c.label);
    const want = oklabRampCode(c.value / 255);
    if (offBy(got, want) > 1) failures.push(`${c.label}: pixel (${c.px.join(', ')}) is [${got.join(', ')}], not the ramp's OKLab color at ${c.value} ÷ 255 [${want.join(', ')}] within 1 code value`);
  });
  return failures;
}

describe(`${ID} maximum intensity through two cubes on one axis`, () => {
  it(`${ID} the centre pixel shows the ramp's color at 200 ÷ 255 at 96 and 192 steps and with the cubes swapped, a ray beside the 200 cube's silhouette shows 100 ÷ 255, and a planted mean along the ray and a planted first value above a threshold each fail naming the pixel`, () => {
    requireMetal();
    none(maxFailures(), 'the two-cube maximum-intensity volume');
    failsNaming(maxFailures('data_max_mean_along_ray'), [/200 in front, 96 steps: pixel \(100, 100\)/], '--planted data_max_mean_along_ray');
    failsNaming(maxFailures('data_max_first_above_threshold'), [/swapped, 96 steps: pixel \(100, 100\)/], '--planted data_max_first_above_threshold');
  }, 1_800_000);
});
