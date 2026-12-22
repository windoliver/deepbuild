import { describe, expect, it } from 'vitest';
import { FLOOR_ALBEDO, SUNLIT_SIZE, SUN_VIEW, skyRadiance, sunDirection, sunHdr, sunViewDoc, sunlitFloorDoc } from './fixtures.ts';
import {
  AC, LIT_ONLY_IN_THE_FINAL, TIMEOUT, failsNaming, finalCall, fmt, frameAt, framesOf, linearOf, luminance, none, pinholeBasis, runFinals, useDir, useGpu, writeJson,
  type JsonObject, type Planted, type Rgb32, type Size,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SUNS = [{ name: 'the sun in a middle row (elevation 30°)', elevation: 30 }, { name: 'the sun in a polar row (elevation 85°)', elevation: 85 }];

function cosineSampledMoments(view: Rgb32, elevation: number): { mean: number; variance: number } {
  const [w, h] = SUN_VIEW.size; const { f, r, u, focal } = pinholeBasis({ position: [0, 0, 0], target: sunDirection(elevation), fov: SUN_VIEW.fov, size: SUN_VIEW.size });
  let first = skyRadiance; let second = skyRadiance ** 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (x + 0.5 - w / 2) / focal; const b = (h / 2 - y - 0.5) / focal; const long = Math.hypot(1, a, b);
    const density = ((f[1] + a * r[1] + b * u[1]) / long) / Math.PI / (focal ** 2 * long ** 3); const l = luminance(view, x, y);
    first += (l - skyRadiance) * density; second += (l ** 2 - skyRadiance ** 2) * density;
  }
  return { mean: FLOOR_ALBEDO * first, variance: FLOOR_ALBEDO ** 2 * (second - first ** 2) };
}
function pixelMoments(img: Rgb32): { mean: number; variance: number } {
  const values = Array.from({ length: img.width * img.height }, (_, k) => luminance(img, k % img.width, Math.floor(k / img.width)));
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return { mean, variance: values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1) };
}
function sunlit(planted?: Planted): { means: string[]; variances: string[] } {
  const means: string[] = []; const variances: string[] = [];
  for (const { name, elevation } of SUNS) {
    const out = dir(); const env = sunHdr(out, elevation);
    const shared = { assets: [env], match: LIT_ONLY_IN_THE_FINAL }; const floor = writeJson(out, 'floor', sunlitFloorDoc(env.sha));
    const image = (reply: JsonObject, size: Size, what: string): Rgb32 => linearOf(out, frameAt(framesOf(reply, what), 0, what), size, what);
    const [view] = runFinals(gpu(), out, [finalCall(writeJson(out, 'view', sunViewDoc(env.sha, elevation)), { ...shared, size: SUN_VIEW.size, path: { samples: 256, bounces: 1 } })]);
    const alone = cosineSampledMoments(image(view!, SUN_VIEW.size, `the view of ${name}`), elevation);
    expect(alone.mean, `${name}: the view holds the sun's light`).toBeGreaterThan(1.5 * FLOOR_ALBEDO * skyRadiance);
    const [few, many] = runFinals(gpu(), out, [64, 4096].map((samples) => finalCall(floor, { ...shared, size: SUNLIT_SIZE, path: { samples, bounces: 1 } })), planted);
    const at64 = pixelMoments(image(few!, SUNLIT_SIZE, `${name} at 64 samples`)).variance; const mean = pixelMoments(image(many!, SUNLIT_SIZE, `${name} at 4,096 samples`)).mean;
    if (!(Math.abs(mean / alone.mean - 1) <= 0.01)) means.push(`${name}: the floor's mean is ${fmt(mean)} against BSDF sampling's ${fmt(alone.mean)}, ${fmt(100 * (mean / alone.mean - 1))}% off`);
    if (!(at64 * 4 <= alone.variance / 64)) variances.push(`${name}: the variance at 64 samples is ${fmt(at64)} against BSDF sampling's ${fmt(alone.variance / 64)}, under 4× lower`);
  }
  return { means, variances };
}

describe(`${AC[6]} a small sun in an HDRI is sampled where its light is`, () => {
  it(`${AC[6]} under an HDRI with a 0.5° sun the floor's variance at 64 samples is at least 4× lower than BSDF sampling's alone, and its mean is the same within 1%`, () => {
    const { means, variances } = sunlit();
    none([...means, ...variances], 'the floor under a 0.5° sun');
  }, TIMEOUT);

  it(`${AC[6]} planted sky_pdf_ignores_solid_angle fails the mean with the sun in a polar row`, () => {
    failsNaming(sunlit('sky_pdf_ignores_solid_angle').means, ['polar row'], 'a sky pdf that ignores solid angle');
  }, TIMEOUT);
});
