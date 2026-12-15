import { describe, expect, it } from 'vitest';
import { PLANT_FEATURE, SCENES, TIMEOUT, probe, restoreFacts, restoreFailures, show, sleepingBodyFailures } from './helpers.ts';

const AC3 = 'AC3 #5129';

describe(`${AC3} the bit-for-bit restore judge on scenes whose contacts are solved after the restore`, () => {
  it(`${AC3} the change restored into a fresh and a rolled-back backend steps 120 steps bit for bit as the straight run on the awake pile stack(5, 8, 5) and the moving pile, every body awake at the checkpoint`, () => {
    const head = probe('head');
    const failures = SCENES.flatMap((scene) => {
      const facts = restoreFacts(head, scene);
      return [...sleepingBodyFailures(facts, scene), ...restoreFailures(facts, scene)];
    });
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${AC3} a planted codec that drops the warm-start impulses (feature ${PLANT_FEATURE}) fails the same judge on the awake pile and on the moving pile`, () => {
    const plant = probe('plant');
    for (const scene of SCENES) {
      const facts = restoreFacts(plant, scene);
      expect(restoreFailures(facts, scene).length, `the planted codec's ${scene} restore: ${show(facts)}`).toBeGreaterThan(0);
    }
  }, TIMEOUT);
});
