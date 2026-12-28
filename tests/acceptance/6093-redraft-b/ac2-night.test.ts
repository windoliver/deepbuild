import { describe, expect, it } from 'vitest';
import { AC, castle, drawAt, nightFailures, readNight, requireGpu, spanSeconds, storybookCastle, useGpuBin, useOut, withoutParticles, type Example } from './helpers.ts';

const gpu = useGpuBin();
const out = useOut();
const TARGETS = ['final', 'ids', 'linear'];

function nightAtMiddle(bin: string, dir: string, ex: Example): string[] {
  const middle = spanSeconds(ex.doc) / 2;
  const [asDrawn] = drawAt(bin, dir, ex, [middle], TARGETS);
  const [trailless] = drawAt(bin, dir, withoutParticles(ex), [middle], TARGETS);
  for (const d of [asDrawn!, trailless!]) expect(d.refused, `${d.what} was drawn, not refused`).toBeNull();
  return nightFailures(`${ex.name} at ${middle} s`, readNight(asDrawn!, trailless!));
}

describe(`${AC[2]} the storybook castle is at night`, () => {
  it(`${AC[2]} in the middle frame the top fifth averages darker than OKLab L 0.40 with b below 0, a moon disk at least 12 px across shows in the sky brighter than any star, and at least 0.3 % of the pixels are warm highlights`, () => {
    requireGpu();
    const failures = nightAtMiddle(gpu.bin(), out(), storybookCastle());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 3_600_000);

  it(`${AC[2]} planted twin: the castle at dusk, whose sky has no moon, fails the same reading on its moon`, () => {
    requireGpu();
    const failures = nightAtMiddle(gpu.bin(), out(), castle());
    expect(failures.some((f) => f.includes('no moon disk')), `the dusk castle reads as having no moon: ${failures.join('\n')}`).toBe(true);
  }, 3_600_000);
});
