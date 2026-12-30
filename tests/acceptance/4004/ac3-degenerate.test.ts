import { describe, expect, it } from 'vitest';
import { AC, MAX_ITERATIONS, SLAB, TIMEOUT, grazingJobs, solve, useDir, useGpu } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[3]} a walk with no solution ends cleanly`, () => {
  for (const which of ['light', 'receiver'] as const) {
    it(`${AC[3]} with the ${which} in the plane of a slab face, past its edge, every walk stops at iteration 8 unconverged with 0 NaNs, 0 infinities and 0 panics`, () => {
      const jobs = grazingJobs(which, 500);
      const { walks, notFinite } = solve(gpu(), dir(), { mesh: SLAB.mesh, jobs, threads: 1 });
      expect(notFinite, 'no value of any walk is NaN or infinite').toBe(0);
      expect(walks.filter((w) => w.converged).length, 'no walk claims a solution where there is none').toBe(0);
      expect(walks.filter((w) => w.iterations !== MAX_ITERATIONS).map((w) => w.iterations), 'every walk stops at iteration 8').toEqual([]);
      expect(walks.filter((w) => w.weight !== 0).length, 'a walk that found nothing weighs 0').toBe(0);
    }, TIMEOUT);
  }
});
