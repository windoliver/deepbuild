import { describe, expect, it } from 'vitest';
import { AC, SLAB, SPHERE, TIMEOUT, none, receivers, slabWeightFailures, solve, sub, useDir, useGpu, type Shape } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const RECEIVERS = 10_000;

function oneAndEightThreads(shape: Shape) {
  const jobs = receivers(shape, RECEIVERS);
  const one = solve(gpu(), sub(dir(), 'one'), { mesh: shape.mesh, jobs, threads: 1 });
  const eight = solve(gpu(), sub(dir(), 'eight'), { mesh: shape.mesh, jobs, threads: 8 });
  expect(eight.bytes.equals(one.bytes), `${shape.name}: 8 threads write the solved vertices and Jacobian weights of 1 thread bit for bit: ${eight.sha} against ${one.sha}`).toBe(true);
  const found = one.walks.filter((w) => w.converged);
  expect(new Set(found.map((w) => w.vertices.flat().join())).size, `${shape.name}: the walks that converged solved different vertices for different receivers`).toBeGreaterThan(RECEIVERS / 4);
  expect(found.filter((w) => !(w.weight > 0)).length, `${shape.name}: every walk that converged carries a Jacobian weight over 0`).toBe(0);
  return { jobs, walks: one.walks };
}

describe(`${AC[2]} solved walks do not depend on the thread count`, () => {
  it(`${AC[2]} 10,000 seeded receivers under the slab give bit-identical vertices and exact Jacobian weights on 1 thread and on 8`, () => {
    const { jobs, walks } = oneAndEightThreads(SLAB);
    none(slabWeightFailures(jobs, walks), 'the slab\'s Jacobian weights');
  }, TIMEOUT);

  it(`${AC[2]} 10,000 seeded receivers behind the sphere give bit-identical vertices and Jacobian weights on 1 thread and on 8`, () => {
    oneAndEightThreads(SPHERE);
  }, TIMEOUT);
});
