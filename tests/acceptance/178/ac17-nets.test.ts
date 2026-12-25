import { describe, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, none, runSampler, useDir, useGpu, type Planted } from './helpers.ts';
import { netFailures } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const PIXELS: [number, number][] = Array.from({ length: 64 }, (_, k) => [37 + 101 * (k % 8), 11 + 53 * Math.floor(k / 8)]);
const GROUPS = 8;

function prefixFailures(planted?: Planted): string[] {
  const value = runSampler(gpu(), dir(), { seed: 178_178_178, frame: 15, pixels: PIXELS, samples: 1024, groups: GROUPS }, planted);
  const failures: string[] = [];
  PIXELS.forEach(([x, y], p) => {
    for (let g = 0; g < GROUPS; g++) {
      const points: [number, number][] = Array.from({ length: 1024 }, (_, i) => [value(p, i, g, 0), value(p, i, g, 1)]);
      for (let m = 1; m <= 10; m++) for (const f of netFailures(points.slice(0, 2 ** m), m)) failures.push(`pixel (${x}, ${y}) group ${g}: the prefix of ${2 ** m} points is no (0, ${m}, 2)-net: ${f}`);
    }
  });
  return failures;
}

describe(`${AC[17]} every power-of-two prefix of a pixel's samples is a (0, m, 2)-net`, () => {
  it(`${AC[17]} for 64 pixels and 8 dimension groups, every prefix from 2 to 1,024 of the first two dimensions holds exactly one point in each elementary interval`, () => {
    none(prefixFailures(), 'the final\'s sampler');
  }, TIMEOUT);

  it(`${AC[17]} planted sampler_hash_per_sample fails, naming the prefix`, () => {
    failsNaming(prefixFailures('sampler_hash_per_sample'), ['prefix of 2 points', 'prefix of 1024 points'], 'a sampler that hashes each sample alone');
  }, TIMEOUT);
});
