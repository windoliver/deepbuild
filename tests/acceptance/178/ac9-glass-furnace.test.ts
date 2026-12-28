import { describe, expect, it } from 'vitest';
import { TRIO, TRIO_SIZE, glassFurnaceDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, frameAt, framesOf, furnaceFailures, idsOf, linearOf, meanOver, none, pixelsOf, runFinals, sub, uniformHdr, useDir,
  useGpu, writeJson, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

function glassFurnace(planted?: Planted): { failures: string[]; iridescent: number } {
  const out = dir(); const env = uniformHdr(out); const doc = glassFurnaceDoc(env.sha);
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'glass-furnace', doc), { path: { samples: 1024 }, size: TRIO_SIZE, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted);
  const frame = frameAt(framesOf(reply!, 'the glass furnace'), 0, 'the glass furnace');
  const img = linearOf(out, frame, TRIO_SIZE, 'the glass furnace'); const ids = idsOf(out, frame, 'the glass furnace');
  const inner = pixelsOf(ids, TRIO_SIZE, TRIO[2]![0], 3);
  expect(inner.length, 'the iridescent sphere covers pixels well inside its silhouette').toBeGreaterThan(500);
  return { failures: furnaceFailures(img, ids, doc), iridescent: (meanOver(img, inner, 0) + meanOver(img, inner, 1) + meanOver(img, inner, 2)) / 3 };
}

describe(`${AC[9]} clear, dispersive and iridescent glass in the white furnace`, () => {
  it(`${AC[9]} glass spheres of ior 1.5 with no attenuation, clear, with dispersion 1 and with iridescence weight 1, render every pixel at 1 within 1% at 1,024 samples`, () => {
    none(glassFurnace().failures, 'the glass furnace');
  }, TIMEOUT);

  it(`${AC[9]} planted thin_film_outside_refraction renders the iridescent sphere above 1 and fails`, () => {
    const planted = glassFurnace('thin_film_outside_refraction');
    expect(planted.iridescent, 'the iridescent sphere reads above 1 when its film reflection is not taken from the refracted path').toBeGreaterThan(1.01);
    failsNaming(planted.failures, ['glass_iridescence'], 'a final that adds the thin film\'s reflection on top of the refracted path');
  }, TIMEOUT);
});
