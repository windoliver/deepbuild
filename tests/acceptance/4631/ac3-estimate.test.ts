import { describe, it } from 'vitest';
import { SCENE_PASSES, coefficientsWith, costOfScene, failsNaming, gpuTotalMs, none, passGpuMs, presented, sceneDoc, useDeepShow, useScratch, within, type JsonObject } from './helpers.ts';

const deepShow = useDeepShow();
const scratch = useScratch();
const SIZES: [number, number][] = [[256, 256], [1920, 1080]];

function terms(fixed: boolean): Record<string, JsonObject> {
  return Object.fromEntries(SCENE_PASSES.map((p) => [p, { ns_per_px: 0.05, bytes_per_px: 8, ...(fixed ? { ns_per_pass: 25_000 } : {}) }]));
}

function fixedPartFailures(planted?: string): string[] {
  const withFixed = coefficientsWith(scratch(), 'fixed.json', terms(true));
  const without = coefficientsWith(scratch(), 'pixels.json', terms(false));
  const out: string[] = [];
  for (const size of SIZES) {
    const doc = sceneDoc(size, { class: 'export' });
    const a = costOfScene(deepShow(), withFixed, scratch(), doc, planted);
    const b = costOfScene(deepShow(), without, scratch(), doc, planted);
    presented(a, `the scene at ${size.join(' × ')} with fixed parts`);
    presented(b, `the scene at ${size.join(' × ')} without them`);
    const [ta, tb] = [gpuTotalMs(a.cost), gpuTotalMs(b.cost)];
    console.log(`AC3 at ${size.join(' × ')}: GPU ${String(ta)} ms with the fixed parts, ${String(tb)} ms without`);
    if (ta === null || tb === null || !within(ta - tb, 0.1, 0.001)) out.push(`at ${size.join(' × ')}: the GPU estimate with four fixed parts of 25,000 ns is ${String(ta)} ms and without them ${String(tb)} ms, not 0.1 ms more`);
    for (const pass of SCENE_PASSES) {
      const [pa, pb] = [passGpuMs(a.cost, pass), passGpuMs(b.cost, pass)];
      if (pa === null || pb === null || !within(pa - pb, 0.025, 0.001)) out.push(`at ${size.join(' × ')}: cost's row for ${pass} is ${String(pa)} ms with its fixed part and ${String(pb)} ms without, not 0.025 ms more`);
    }
  }
  return out;
}

describe('AC3 the estimate charges each pass a document turns on its fixed part, and cost lists it', () => {
  it('AC3 four passes with an ns_per_pass of 25,000 estimate 0.1 ms more GPU at 256 × 256 and at 1920 × 1080, and cost lists each pass with its 0.025 ms', () => {
    none(fixedPartFailures(), 'the estimates with and without the fixed parts');
  });

  it('AC3 a planted estimate that prices pixels alone gives equal estimates and fails, naming each pass', () => {
    failsNaming(fixedPartFailures('prices_pixels_alone'), ['0.1 ms more', ...SCENE_PASSES], 'the planted estimate that prices pixels alone');
  });
});
