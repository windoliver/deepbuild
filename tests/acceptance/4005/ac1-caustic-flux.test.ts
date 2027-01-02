import { describe, expect, it } from 'vitest';
import {
  AC, CAUSTICS, FLOOR, RADIUS, TIMEOUT, cellLux, floorCellsWithin, fluxOver, fmt, irradianceOf, sphereOnFloorDoc, sub, useDir, useGpu, type PathFields,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SEEDS = Array.from({ length: 16 }, (_, k) => 4005 + k);
const CAUSTIC = floorCellsWithin(0.9 * RADIUS);
const CORE = floorCellsWithin(0.25 * RADIUS);
let reference: Float32Array | undefined;

function floorAt(seed: number, path: PathFields, name: string): Float32Array {
  return irradianceOf(gpu(), sub(dir(), name), sphereOnFloorDoc(seed), [FLOOR], path)[0]!;
}
function unbiasedReference(): Float32Array {
  reference ??= floorAt(SEEDS[0]!, { samples: 16_384, unbiased: true }, 'reference');
  return reference;
}
function coreVariance(runs: Float32Array[]): { variance: number; mean: number } {
  let variance = 0; let mean = 0;
  for (const k of CORE) {
    const values = runs.map((cells) => cellLux(cells, k));
    const m = values.reduce((a, b) => a + b, 0) / values.length;
    variance += values.reduce((a, b) => a + (b - m) ** 2, 0) / (values.length - 1);
    mean += m;
  }
  return { variance: variance / CORE.length, mean: mean / CORE.length };
}
const coreMean = (cells: Float32Array): number => CORE.reduce((a, k) => a + cellLux(cells, k), 0) / CORE.length;

describe(`${AC[1]} the manifold solver makes a sun caustic under a glass sphere converge at 64 samples`, () => {
  it(`${AC[1]} integrated caustic flux on the floor at 64 samples with caustics matches the 16,384-sample unbiased reference within 5%`, () => {
    const exact = fluxOver(unbiasedReference(), CAUSTIC);
    const found = fluxOver(floorAt(SEEDS[0]!, { samples: 64, caustics: CAUSTICS }, 'caustics'), CAUSTIC);
    expect(exact, 'the unbiased reference carries caustic flux under the sphere').toBeGreaterThan(0);
    expect(Math.abs(found / exact - 1), `caustic flux at 64 samples ${fmt(found)} lm against the reference's ${fmt(exact)} lm`).toBeLessThanOrEqual(0.05);
  }, TIMEOUT);

  it(`${AC[1]} the caustic core's variance at 64 samples with caustics is at least 4 times lower than 64 unguided samples over 16 seeds`, () => {
    const manifold = coreVariance(SEEDS.map((seed) => floorAt(seed, { samples: 64, caustics: CAUSTICS }, `caustics-${seed}`)));
    const unguided = coreVariance(SEEDS.map((seed) => floorAt(seed, { samples: 64 }, `unguided-${seed}`)));
    const exact = coreMean(unbiasedReference());
    expect(Math.abs(manifold.mean / exact - 1), `the core's mean irradiance with caustics ${fmt(manifold.mean)} lx against the reference's ${fmt(exact)} lx`).toBeLessThanOrEqual(0.1);
    expect(unguided.variance, `the unguided core variance ${fmt(unguided.variance)} lx² is at least 4 × the variance with caustics ${fmt(manifold.variance)} lx²`).toBeGreaterThanOrEqual(4 * manifold.variance);
  }, TIMEOUT);
});
