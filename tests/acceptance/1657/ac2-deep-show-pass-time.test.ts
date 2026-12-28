import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, inconclusive, passTimesOffCalibration, requireMetal, settle, show, useBin, useTemp, type Settled } from './helpers.ts';

const FIRST_WASHES = 100;
const BOUND = 0.25;

function aboutOneMs(bin: string, temp: () => string, planted?: string): Settled {
  const first = settle(bin, temp(), FIRST_WASHES);
  expect(first.calibratedMs, `the settle reply carries the calibration code's reading of its pass: ${show(first.raw)}`).not.toBeNull();
  const washes = Math.min(20_000, Math.max(1, Math.round(FIRST_WASHES / first.calibratedMs!)));
  const sized = settle(bin, temp(), washes, planted);
  if (!(sized.calibratedMs !== null && sized.calibratedMs >= 0.5 && sized.calibratedMs <= 2)) inconclusive(`${washes} washes didn't size the pass to about 1 ms: the calibration code reads ${String(sized.calibratedMs)} ms`);
  return sized;
}

describe(`${AC[2]} deep_show's pass time is read after its pass finishes`, () => {
  const bin = useBin('deep-show');
  const temp = useTemp();

  it(`${AC[2]} deep_show's pass time for a pass of about 1 ms is within 25% of the calibration code's reading of it, every frame`, () => {
    requireMetal();
    const s = aboutOneMs(bin(), temp);
    expect(passTimesOffCalibration(s, BOUND), `pass times ${show(s.passMs)} against ${String(s.calibratedMs)} ms`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} the planted same-encoder resolve reads 0 and fails`, () => {
    requireMetal();
    const s = aboutOneMs(bin(), temp, 'resolves_in_pass_encoder');
    expect(s.passMs.some((ms) => ms === 0), `a pass time reads 0 under the same-encoder resolve: ${show(s.passMs)}`).toBe(true);
    expect(passTimesOffCalibration(s, BOUND).length, 'the same-encoder resolve fails the 25% bound').toBeGreaterThan(0);
  }, TIMEOUT);
});
