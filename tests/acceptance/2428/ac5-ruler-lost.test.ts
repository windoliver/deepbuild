import { describe, expect, it } from 'vitest';
import { bestShare, found70 } from './fixtures.ts';
import { AC, TIMEOUT, none, ranBeside, refusal, show } from './helpers.ts';

describe(`${AC[5]} a result whose hero came back with 70% of its cells equal`, () => {
  it(`${AC[5]} the recorded result whose hero came back with 70% of its cells equal is refused with drawing.ruler_lost naming 0.70, and stores nothing`, async () => {
    const b = found70();
    expect([bestShare(b), b.changed], "the fixture: the hero's upper 960 opaque cells redrawn in colors it doesn't hold, 70% of its 3,200 cells equal at the best block and place").toEqual([0.7, 960]);
    const ran = await ranBeside(b);
    console.log(`${AC[5]}: ${show(ran.r.value, 600)}`);
    none(refusal(ran, 'drawing.ruler_lost', /(?<![\d.])0\.70?(?!\d)/), 'the lost ruler');
  }, TIMEOUT);
});
