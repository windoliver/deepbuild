import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { AC, spreadsOf, stretchOfTheRefraction } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[1]} the glow of a disk 2 m behind a flat pane, in a final at 512² and 4,096 samples`, () => {
  it(`${AC[1]} is at least twice as wide along u as along v at strength 0.5, and as wide along both within 5% at strength 0`, () => {
    none(stretchOfTheRefraction(gpu(), dir()).failures, 'the pane in a final');
  }, TIMEOUT);

  it(`${AC[1]} through a planted tracer that refracts through the round distribution has a ratio within 5% of 1 at strength 0.5 and fails, naming the pane and both spreads`, () => {
    const { brushed, failures } = stretchOfTheRefraction(gpu(), dir(), 'final_refracts_round');
    expect(Math.abs(brushed.u / brushed.v - 1), `the planted tracer's ${spreadsOf(brushed)}`).toBeLessThanOrEqual(0.05);
    failsNaming(failures, `at strength 0.5 the ${spreadsOf(brushed)}`, '--planted final_refracts_round');
  }, TIMEOUT);
});
