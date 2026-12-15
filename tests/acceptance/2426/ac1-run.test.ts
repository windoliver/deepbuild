import { describe, expect, it } from 'vitest';
import { PALETTE, RUN_GROUND, runOfEight } from './clips.ts';
import { AC, PLANTS, frameNamed, framesFailures, framesFailuresPlanted, naming, shown } from './helpers.ts';

describe(`${AC[1]} a run that leaves the ground on its unmarked frames`, () => {
  it(`${AC[1]} the eight-frame run whose frames 3, 4, 7 and 8 leave the ground by 4, 3, 6 and 3 px passes with ground [1, 2, 5, 6], and with no ground fails with sprite.drift naming frame 3`, async () => {
    const run = runOfEight();
    const marked = await framesFailures(run, PALETTE, { ground: RUN_GROUND });
    expect(marked, `sprite.frames passes the run with ground [1, 2, 5, 6]: ${shown(marked)}`).toEqual([]);
    const unmarked = await framesFailures(run, PALETTE);
    expect(naming(unmarked, 'sprite.drift', frameNamed(3)), `sprite.frames fails the run with no ground with sprite.drift naming frame 3: ${shown(unmarked)}`).not.toEqual([]);
  });

  it(`${AC[1]} planted ${PLANTS.box} reads the box on the standing frames and fails the marked run with sprite.drift`, () => {
    const planted = framesFailuresPlanted(PLANTS.box, runOfEight(), PALETTE, { ground: RUN_GROUND });
    expect(naming(planted, 'sprite.drift'), `the planted check fails the run with ground [1, 2, 5, 6] with sprite.drift: ${shown(planted)}`).not.toEqual([]);
  });
});
