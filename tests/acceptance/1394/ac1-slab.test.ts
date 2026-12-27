import { describe, expect, it } from 'vitest';
import { AC, RGB, TIMEOUT, estimateOf, extinction, fogBox, runGpu, samplesOf, useDir, useGpu, type Medium } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const N = 1_000_000;
const DEPTH = 2;
const MEDIUM: Medium = { sigma_a: [0.1, 0.2, 0.3], sigma_s: [0.3, 0.3, 0.3], density: 1, phase: 'isotropic', g: 0 };

describe(`${AC[1]} ratio tracking through a homogeneous slab`, () => {
  it(`${AC[1]} 1e6 samples through a 2 m slab of optical depth 0.8, 1 and 1.2 contain exp(−τ) within 3 standard errors in every channel`, () => {
    const [reply] = runGpu(gpu(), dir(), [{ call: 'medium', mode: 'transmittance', volume: fogBox([4, 4, DEPTH], MEDIUM), origin: [0.3, -0.2, -2], dir: [0, 0, 1], samples: N, seed: 11 }]);
    const { mean, se } = estimateOf(samplesOf(reply!, N, 'the slab'), 'the slab');
    extinction(MEDIUM).forEach((sigma, c) => {
      const want = Math.exp(-sigma * DEPTH); const said = `${RGB[c]}: ${mean[c]} ± ${se[c]} over ${N} samples against exp(−${sigma * DEPTH}) = ${want}`;
      console.log(`${AC[1]} ${said}`);
      expect(se[c], `${said}: a tracked mean carries a standard error`).toBeGreaterThan(0);
      expect(se[c], `${said}: the standard error of 1e6 samples is under 0.2%`).toBeLessThan(2e-3);
      expect(Math.abs(mean[c]! - want), said).toBeLessThanOrEqual(3 * se[c]!);
    });
  }, TIMEOUT);
});
