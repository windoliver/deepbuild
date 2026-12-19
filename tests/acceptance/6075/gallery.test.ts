import { describe, expect, it } from 'vitest';
import { AC2, TIMEOUT, galleryLogicGoldens, sameJson, show } from './helpers.ts';

describe(`${AC2} the shipped logic games keep their stored hashes`, () => {
  it(`${AC2} every gallery logic game plays to the deep hash its golden stores`, () => {
    const runs = galleryLogicGoldens();
    expect(runs.length, 'the gallery ships logic games with stored deep hashes').toBeGreaterThan(0);
    const changed = runs.filter((r) => !sameJson(r.played, r.stored)).map((r) => `${r.name}: stored ${show(r.stored)}, played ${show(r.played)}`);
    expect(changed, `${changed.length} of ${runs.length} logic games play to another deep hash than their golden's`).toEqual([]);
  }, TIMEOUT);
});
