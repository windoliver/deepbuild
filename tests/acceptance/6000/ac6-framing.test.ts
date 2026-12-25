import { describe, it } from 'vitest';
import { AT_WALL, BEHIND, CRATE, HELD, WALL, crateBehindBox, eyeAtWall } from './fixtures.ts';
import { AC, failsNaming, framing, none, shown, useBin, useDir, type Framed, type JsonValue } from './helpers.ts';

const show = useBin('deep-show');
const dir = useDir();
function countedInShare({ shares, row }: Framed): string[] {
  const read = shares.filter((s) => s.item === CRATE);
  return read.length > 0 && read.every((s) => s.value === 0 && s.occluders.length === 0)
    ? [] : [`the ${CRATE}'s occluded share reads ${shown(read as unknown as JsonValue)}, not 0 behind nothing: ${shown(row, 900)}`];
}
function countedInClearance({ result, row, clearances, failed }: Framed): string[] {
  const near = clearances.filter((c) => c.item === HELD || c.value < AT_WALL.clearance);
  return [
    ...(result === 'PASS' && failed('clearance').length === 0 ? [] : [`the camera 0.25 m from the ${WALL} is ${result}, its clearance failing on ${failed('clearance').join(', ') || 'nothing'}: ${shown(row, 900)}`]),
    ...(clearances.length > 0 ? [] : [`the row lists no clearance it measured: ${shown(row, 900)}`]),
    ...near.map((c) => `the camera's clearance measures ${c.value} m to ${c.item}`),
  ];
}

describe(`${AC[6]} framing checks through the camera that holds a box`, () => {
  it(`${AC[6]} a kept crate wholly behind the box reads an occluded share of 0, and the camera 0.25 m from the wall passes a clearance of 0.2 m with the box reaching past it`, () => {
    none([...countedInShare(framing(show(), dir(), crateBehindBox(), BEHIND)), ...countedInClearance(framing(show(), dir(), eyeAtWall(), AT_WALL))], 'the framing checks with a held box');
  });

  it(`${AC[6]} a planted check that counts held items fails both, naming the box`, () => {
    failsNaming(countedInShare(framing(show(), dir(), crateBehindBox(), BEHIND, 'framing_counts_held_items')), HELD, 'an occluded share that counts held items');
    failsNaming(countedInClearance(framing(show(), dir(), eyeAtWall(), AT_WALL, 'framing_counts_held_items')), HELD, 'a clearance that counts held items');
  });
});
