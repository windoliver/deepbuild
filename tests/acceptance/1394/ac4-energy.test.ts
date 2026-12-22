import { describe, expect, it } from 'vitest';
import { CHORD, DIR, MEDIUM, ORIGIN, RADIUS, shareOf, walkCall } from './ball.ts';
import { AC, RGB, TIMEOUT, extinction, runGpu, useDir, useGpu } from './helpers.ts';
import { analogSphere } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const N = 10_000_000;
const OURS = 2_000_000;

describe(`${AC[4]} a closed sphere keeps its energy`, () => {
  it(`${AC[4]} transmitted, scattered and absorbed, each from its own ensemble of 1e7, sum to 1 within 1e-3, and each is the share an analog f64 walk of our own finds`, () => {
    const replies = runGpu(gpu(), dir(), [walkCall(N, 41, false), walkCall(N, 42, false), walkCall(N, 43, false)]);
    const [transmitted, scattered, absorbed] = (['transmitted', 'scattered', 'absorbed'] as const).map((share, k) => shareOf(replies[k]!, share, N, `the ${share} ensemble`));
    const sigma = extinction(MEDIUM);
    RGB.forEach((name, c) => {
      const got = [transmitted!, scattered!, absorbed!].map((e) => ({ mean: e.mean[c]!, se: e.se[c]! })); const sum = got.reduce((s, e) => s + e.mean, 0);
      const ours = analogSphere(MEDIUM.sigma_a[c]!, MEDIUM.sigma_s[c]!, MEDIUM.g!, RADIUS, ORIGIN, DIR, OURS, 44 + c);
      console.log(`${AC[4]} ${name}: ${got.map((e) => `${e.mean} ± ${e.se}`).join(' + ')} = ${sum} over 3 × ${N} samples; ours over ${OURS}: ${JSON.stringify(ours)}`);
      expect(Math.abs(sum - 1), `${name}: the three shares sum to ${sum}`).toBeLessThan(1e-3);
      const want = [Math.exp(-sigma[c]! * CHORD), ours.scattered, ours.absorbed];
      got.forEach((e, k) => {
        const own = k === 0 ? 0 : Math.sqrt((want[k]! * (1 - want[k]!)) / OURS);
        expect(e.se, `${name}: share ${k} carries a standard error under 5e-4`).toBeLessThan(5e-4);
        expect(Math.abs(e.mean - want[k]!), `${name}: ${['transmitted', 'scattered', 'absorbed'][k]} is ${e.mean} ± ${e.se}, ours ${want[k]} ± ${own}`).toBeLessThanOrEqual(4 * Math.hypot(e.se, own));
      });
    });
  }, TIMEOUT);
});
