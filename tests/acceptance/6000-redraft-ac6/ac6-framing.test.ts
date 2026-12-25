import { describe, expect, it } from 'vitest';
import { framing, useDeepShow, useDir, type Planted } from './helpers.ts';
import { clearanceFaults, shareFaults } from './reading.ts';
import { HELD, crateBehindBox, eyeAtWall } from './scene.ts';

const AC6 = 'AC6 #6000.3543067c';
const show = useDeepShow();
const dir = useDir();
function framed(holdsBox: boolean, planted?: Planted) {
  const [hidden, near] = [crateBehindBox, eyeAtWall].map((scene) => framing(show(), dir(), scene(holdsBox), planted)) as [ReturnType<typeof framing>, ReturnType<typeof framing>];
  return { hidden, near, faults: [...shareFaults(hidden.reading), ...clearanceFaults(near.reading)], rows: `${hidden.row}\n${near.row}` };
}

describe(`${AC6} framing checks through the camera that holds a box`, () => {
  it(`${AC6} with no held box both scenes pass: the crate reads an occluded share of 0, and the camera is 0.25 m from the wall`, () => {
    const { faults, rows } = framed(false);
    expect(faults, `the scenes themselves, no box held:\n${rows}`).toEqual([]);
  });

  it(`${AC6} a kept crate wholly behind the held box reads an occluded share of 0, and the camera 0.25 m from the wall passes a clearance of 0.2 m with the box reaching past it`, () => {
    const { faults, rows } = framed(true);
    expect(faults, `the scenes with a held box:\n${rows}`).toEqual([]);
  });

  it(`${AC6} a planted check that counts held items fails both, naming the box`, () => {
    const { hidden, near, rows } = framed(true, 'framing_counts_held_items');
    expect([hidden.reading.result, near.reading.result], `both rows fail:\n${rows}`).toEqual(['FAIL', 'FAIL']);
    expect(shareFaults(hidden.reading).join('\n'), `the occluded share names the box:\n${rows}`).toContain(HELD);
    expect(clearanceFaults(near.reading).join('\n'), `the clearance names the box:\n${rows}`).toContain(HELD);
  });
});
