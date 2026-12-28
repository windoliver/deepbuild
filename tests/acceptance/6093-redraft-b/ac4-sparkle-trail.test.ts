import { describe, expect, it } from 'vitest';
import { AC, castle, drawAt, requireGpu, sparkleTrailFailures, storybookCastle, trailTimes, useGpuBin, useOut, withoutParticles, type Example } from './helpers.ts';

const gpu = useGpuBin();
const out = useOut();

function trailReading(bin: string, dir: string, ex: Example): string[] {
  const times = trailTimes(ex.doc);
  return sparkleTrailFailures(ex, drawAt(bin, dir, ex, times), drawAt(bin, dir, withoutParticles(ex), times));
}

describe(`${AC[4]} a trail of sparkles moves, and nothing else does`, () => {
  it(`${AC[4]} the storybook castle holds a particles@1 item, its frames 0.5 s apart differ in at least 200 px, and with its particles@1 items removed the same two times draw identically`, () => {
    requireGpu();
    const failures = trailReading(gpu.bin(), out(), storybookCastle());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 3_600_000);

  it(`${AC[4]} planted twin: the castle, which holds no particles@1 item and orbits its camera, fails the same reading`, () => {
    requireGpu();
    const failures = trailReading(gpu.bin(), out(), castle());
    expect(failures.some((f) => f.includes('holds no particles@1 item')), failures.join('\n')).toBe(true);
    expect(failures.some((f) => f.includes('not drawn identically')), failures.join('\n')).toBe(true);
  }, 3_600_000);
});
