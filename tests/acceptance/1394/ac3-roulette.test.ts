import { describe, expect, it } from 'vitest';
import { shareOf, walkCall } from './ball.ts';
import { AC, RGB, TIMEOUT, num, runGpu, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const PAIRS = 1_000_000;

describe(`${AC[3]} Russian roulette on against off`, () => {
  it(`${AC[3]} over 1e6 paired walks of a scattering sphere the energy with roulette is under 0.2% from the energy without, and both contain the analytic 1 within 3 standard errors`, () => {
    const [off, on] = runGpu(gpu(), dir(), [walkCall(PAIRS, 33, false), walkCall(PAIRS, 33, true)]);
    const a = shareOf(off!, 'total', PAIRS, 'roulette off'); const b = shareOf(on!, 'total', PAIRS, 'roulette on');
    expect(num(off!['ended'], 'roulette off: ended'), 'no walk ends by roulette when it is off').toBe(0);
    expect(num(on!['ended'], 'roulette on: ended'), 'roulette ends some walks when it is on').toBeGreaterThan(1000);
    RGB.forEach((name, c) => {
      const said = `${name}: on ${b.mean[c]} ± ${b.se[c]}, off ${a.mean[c]} ± ${a.se[c]}, over ${PAIRS} pairs`;
      console.log(`${AC[3]} ${said}`);
      expect(Math.abs(b.mean[c]! / a.mean[c]! - 1), `${said}: the relative difference`).toBeLessThan(0.002);
      expect(Math.max(a.se[c]!, b.se[c]!), `${said}: the standard errors resolve 1%`).toBeLessThan(0.003);
      expect(Math.abs(a.mean[c]! - 1), `${said}: off contains 1`).toBeLessThanOrEqual(3 * a.se[c]! + 1e-9);
      expect(Math.abs(b.mean[c]! - 1), `${said}: on contains 1`).toBeLessThanOrEqual(3 * b.se[c]! + 1e-9);
    });
  }, TIMEOUT);
});
