import { describe, expect, it } from 'vitest';
import {
  AC, FRACTION_FLOOR, SPHERES, SSIM_FLOOR, TIMEOUT, arr, comparedFrames, deltaPool, documentOf, expectVerdict, filesIn, itemsOf, kindOf, none, num, obj, paramsOf,
  reasonOf, regionOf, runOne, runTruth, shippedRow, shown, ssimPools, sub, truthOf, useWorld, type JsonObject, type World,
} from './helpers.ts';

const world = useWorld();
const UNBIASED = { samples: 4096, denoise: 'none', stop: 'none', roulette: 'unbiased' };
const TONE_MAPS = ['none', 'filmic', 'agx', 'neutral'];
const MATCH = { iou: 0.99, exposure: 0.33 };
const REPORTED_WITHIN = 0.01;

let passing: JsonObject | undefined;
function shippedRun(w: World): JsonObject {
  passing ??= runTruth(w, [SPHERES], { keepTwins: true }).get(SPHERES)!;
  return passing;
}

describe('lane truth on the literal scene', () => {
  it(`${AC[1]} the shipped scene of spheres, a plane, a sun and flat ambient passes at 512 by 512 and 4,096 samples, with at least 95% of its lit pixels under ΔE2000 2 and its shadow band's SSIM above 0.96`, () => {
    const row = shippedRow(SPHERES);
    expect([row['samples'], row['size']], 'the row asks for 4,096 samples at 512').toEqual([4096, 512]);
    const items = itemsOf(documentOf(row));
    const count = (kind: RegExp): number => items.filter((item) => kind.test(kindOf(item))).length;
    expect(count(/^ball@1$/), 'the scene holds spheres').toBeGreaterThan(1);
    expect(count(/^light\./), 'the scene holds one light').toBe(1);
    expect(count(/^light\.sun@1$/), 'its light is a sun').toBe(1);
    const sky = paramsOf(items.find((item) => kindOf(item) === 'sky@1') ?? {});
    expect(sky['ambient_top'], 'the ambient is flat').toEqual(sky['ambient_low']);
    expect(Math.max(...arr(sky['ambient_low'], 'the ambient').map(Number)), 'the ambient is on').toBeGreaterThan(0);

    const answer = shippedRun(world());
    expectVerdict(answer, 'PASS');
    const lit = deltaPool(comparedFrames(world(), answer, 'lit'));
    const { band } = ssimPools(comparedFrames(world(), answer, 'shadow_band'));
    expect(lit.fraction, 'the share of lit pixels under ΔE2000 2').toBeGreaterThanOrEqual(FRACTION_FLOOR);
    expect(band, 'the SSIM on the shadow band').toBeGreaterThan(SSIM_FLOOR);
    expect(Math.abs(num(regionOf(answer, 'lit')['fraction'], 'lit.fraction') - lit.fraction), 'the lane reports the lit fraction its frames hold').toBeLessThan(REPORTED_WITHIN);
    expect(Math.abs(num(regionOf(answer, 'shadow_band')['ssim'], 'shadow_band.ssim') - band), 'the lane reports the SSIM its frames hold').toBeLessThan(REPORTED_WITHIN);
  }, TIMEOUT);

  it(`${AC[2]} planted tone_maps_differ is refused, naming both tone maps`, () => {
    const row = runOne(world(), SPHERES, { planted: 'tone_maps_differ' });
    expectVerdict(row, 'INVALID', [/tone[ _]?map/i]);
    const named = TONE_MAPS.filter((name) => new RegExp(`\\b${name}\\b`).test(reasonOf(row)));
    expect(named.length, `the reason names the two tone maps: ${reasonOf(row)}`).toBe(2);
  }, TIMEOUT);

  it(`${AC[3]} planted shadow_edge_hardened fails the shadow band by name while the same SSIM pooled over the whole frame stays above 0.96`, () => {
    const row = runOne(world(), SPHERES, { planted: 'shadow_edge_hardened' });
    expectVerdict(row, 'FAIL', [/shadow[ _]band/i]);
    const { band, frame } = ssimPools(comparedFrames(world(), row, 'shadow_band'));
    expect(band, 'the SSIM on the shadow band').toBeLessThanOrEqual(SSIM_FLOOR);
    expect(frame, 'the SSIM over the whole frame').toBeGreaterThan(SSIM_FLOOR);
  }, TIMEOUT);

  it(`${AC[4]} planted lit_pixels_off, 6% of the lit pixels off by ΔE2000 8, fails the lit region's pass fraction while its mean ΔE2000 stays under 2`, () => {
    const row = runOne(world(), SPHERES, { planted: 'lit_pixels_off' });
    expectVerdict(row, 'FAIL', [/\blit\b/i, /fraction/i]);
    const lit = deltaPool(comparedFrames(world(), row, 'lit'));
    expect(lit.fraction, 'the share of lit pixels under ΔE2000 2').toBeLessThan(FRACTION_FLOOR);
    expect(lit.fraction, 'only the planted pixels and the fixture\'s own misses are off').toBeGreaterThan(0.88);
    expect(lit.mean, 'the mean ΔE2000 over the lit pixels').toBeLessThan(2);
  }, TIMEOUT);

  it(`${AC[5]} planted ambient_dropped passes final.match on every row and fails here, naming the region`, () => {
    const row = runOne(world(), SPHERES, { planted: 'ambient_dropped' });
    expectVerdict(row, 'FAIL', [/\blit\b|shadow[ _]band/i]);
    const match = arr(truthOf(row)['match'], 'truth.match').map((m, i) => obj(m, `truth.match[${i}]`));
    expect(match.length, 'final.match compared the planted frame').toBeGreaterThan(0);
    none(match.filter((m) => num(m['iou'], 'iou') < MATCH.iou || Math.abs(num(m['ev'], 'ev')) > MATCH.exposure).map((m) => shown(m)), 'final.match rows past its limits');
  }, TIMEOUT);

  it(`${AC[7]} planted reference_denoised and reference_stopped are refused before anything is drawn, naming the setting, and the shipped lane states an unbiased reference and runs`, () => {
    for (const [planted, setting] of [['reference_denoised', /denoise/i], ['reference_stopped', /path\.stop/i]] as const) {
      const store = sub(world().dir, planted);
      expectVerdict(runOne(world(), SPHERES, { planted, store }), 'INVALID', [setting]);
      none(filesIn(store).filter((file) => /\.(png|f32|raw)$|(^|\/)finals\//.test(file)), `frames or finals in the store after ${planted}`);
    }
    const answer = shippedRun(world());
    expectVerdict(answer, 'PASS');
    expect(truthOf(answer)['reference'], 'the receipt of the reference').toMatchObject(UNBIASED);
  }, TIMEOUT);
});
