import { describe, expect, test } from 'vitest';
import { AC, TIMEOUT, drawEach, failsNaming, none, requireMetal, underTheGpuLease, useDir, useGpu } from './helpers.ts';
import { COAT, COAT_OP, coatDrawing, coatFailures, drawnPeaks, platePixels, tiltOf } from './coat.ts';

describe('a coat_normal tilted 11.31° toward −v on a coat 1 plate under a sun 45° from its normal', () => {
  const gpu = useGpu();
  const dir = useDir();

  test(`${AC[5]} the coat's specular peak moves by the tilt while the base lobe's stays put, each within 0.5° of a CPU reference`, async () => {
    requireMetal();
    const [frame] = await underTheGpuLease(() => drawEach(gpu(), dir(), [coatDrawing()]));
    none(coatFailures(frame!), 'each lobe\'s specular peak against the CPU reference');
  }, TIMEOUT);

  test(`${AC[5]} the planted output that bends the base normal too moves both peaks and fails, naming the operator`, async () => {
    requireMetal();
    const [frame] = await underTheGpuLease(() => drawEach(gpu(), dir(), [coatDrawing()], 'coat_normal_bends_base'));
    const failures = coatFailures(frame!);
    failsNaming(failures, [COAT_OP, 'base lobe'], 'the planted coat_normal_bends_base');
    const got = drawnPeaks(frame!, platePixels(frame!));
    expect(Math.abs(tiltOf(got.base) - COAT.tilt), `the base lobe's peak moves with the coat's, by ${COAT.tilt.toFixed(2)}°; it read ${tiltOf(got.base).toFixed(2)}°`).toBeLessThanOrEqual(2);
  }, TIMEOUT);
});
