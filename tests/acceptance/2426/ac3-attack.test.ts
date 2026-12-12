import { describe, expect, it } from 'vitest';
import { PALETTE, attackBladeInFrame3, attackFrame2Shifted3px } from './clips.ts';
import { AC, PLANTS, frameNamed, framesFailures, framesFailuresPlanted, naming, shown } from './helpers.ts';

describe(`${AC[3]} a blade's reach is not drift`, () => {
  it(`${AC[3]} the attack whose blade reaches 14 px past the body in frame 3 passes, and the same attack with frame 2 shifted 3 px sideways fails with sprite.sway naming frame 2`, async () => {
    const attack = await framesFailures(attackBladeInFrame3(), PALETTE);
    expect(attack, `sprite.frames passes the attack: ${shown(attack)}`).toEqual([]);
    const shifted = await framesFailures(attackFrame2Shifted3px(), PALETTE);
    expect(naming(shifted, 'sprite.sway', frameNamed(2)), `sprite.frames fails the attack with frame 2 shifted 3 px with sprite.sway naming frame 2: ${shown(shifted)}`).not.toEqual([]);
  });

  it(`${AC[3]} planted ${PLANTS.mean} is pulled by the blade and fails the attack with sprite.sway`, () => {
    const planted = framesFailuresPlanted(PLANTS.mean, attackBladeInFrame3(), PALETTE);
    expect(naming(planted, 'sprite.sway'), `the planted check fails the attack with sprite.sway: ${shown(planted)}`).not.toEqual([]);
  });
});
