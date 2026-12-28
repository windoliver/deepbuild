import { describe, expect, it } from 'vitest';
import { TRIO, TRIO_SIZE, metalFurnaceDoc, trioPixel } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, frameAt, framesOf, furnaceFailures, idsOf, linearOf, none, runFinals, sub, uniformHdr, useDir, useGpu, windowMean,
  writeJson, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function metalFurnace(planted?: Planted): { failures: string[]; roughCentre: number } {
  const out = dir(); const env = uniformHdr(out); const doc = metalFurnaceDoc(env.sha);
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'metal-furnace', doc), { path: { samples: 1024 }, size: TRIO_SIZE, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted);
  const frame = frameAt(framesOf(reply!, 'the metal furnace'), 0, 'the metal furnace');
  const img = linearOf(out, frame, TRIO_SIZE, 'the metal furnace');
  return { failures: furnaceFailures(img, idsOf(out, frame, 'the metal furnace'), doc), roughCentre: windowMean(img, trioPixel(TRIO[2]![1]), 1) };
}

describe(`${AC[8]} white metal in the white furnace`, () => {
  it(`${AC[8]} white metal spheres at roughness 0, 0.5 and 1 in a furnace of radiance 1 render every pixel at 1 within 1% at 1,024 samples`, () => {
    none(metalFurnace().failures, 'the white metal furnace');
  }, TIMEOUT);

  it(`${AC[8]} planted specular_without_ms_compensation renders the roughness 1 sphere's centre at 1 − ln 2 and fails, naming the material`, () => {
    const planted = metalFurnace('specular_without_ms_compensation');
    expect(planted.roughCentre, 'the roughness 1 sphere\'s centre without multiple-scattering compensation reads 1 − ln 2 ≈ 0.307').toBeGreaterThan(0.287);
    expect(planted.roughCentre, 'the roughness 1 sphere\'s centre without multiple-scattering compensation reads 1 − ln 2 ≈ 0.307').toBeLessThan(0.327);
    failsNaming(planted.failures, ['metal_r1'], 'a final without multiple-scattering compensation');
  }, TIMEOUT);
});
