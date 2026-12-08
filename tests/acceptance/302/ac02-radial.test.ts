import { describe, expect, it } from 'vitest';
import { TIMEOUT, advanceOp, atStep, caught, criterion, isStick, listed, named, none, padOp, prebuild, runInput, same, stickValue, type Entry } from './helpers.ts';
import { AXIS, CENTRED, DIAGONAL, RADIAL, axisStick, radialStick, type Piece } from './fixtures.ts';

const CRITERION = 'With `precision: fine`, `shape: radial` and dead zone 0.2, (0.3, 0.05) writes (9,830, 1,638), where `shape: axis` writes (9,830, 0), and (0.1, 0.1) writes (0, 0); a planted radial shape that zeroes each axis inside the dead zone writes (9,830, 0) and fails, naming the entry';
const AC = criterion(2, CRITERION);

prebuild('deep-input');

const PLANTED = 'stick_radial_zeroes_each_axis';
const OPS = [padOp(DIAGONAL, atStep(60)), padOp(CENTRED, atStep(120)), advanceOp(atStep(180))];

function sticks(piece: () => Piece, what: string, planted?: string): Entry[] {
  return runInput(piece().document, [60], OPS, what, planted)[0]!.track.filter(isStick);
}
function stickFailures(entries: Entry[], want: { x: number; y: number }[], what: string): string[] {
  const out: string[] = [];
  want.forEach((w, i) => {
    const e = entries[i];
    const step = i === 0 ? 60 : 120;
    const reading = i === 0 ? '(0.3, 0.05)' : '(0.1, 0.1)';
    if (!e) out.push(`${what}: ${reading} at step ${step} writes no stick entry, want (${w.x}, ${w.y})`);
    else if (!same(e.value, stickValue(w.x, w.y)) || e.control !== 'moves') out.push(`${what}: ${reading} at step ${step} writes ${named(e)}, want (${w.x}, ${w.y})`);
  });
  if (entries.length > want.length) out.push(`${what}: more stick entries than the two readings: ${listed(entries.slice(want.length))}`);
  return out;
}

describe(`${AC} a radial dead zone keeps a diagonal's direction`, () => {
  it(`${AC} with dead zone 0.2, (0.3, 0.05) writes (9,830, 1,638) radial and (9,830, 0) axis, and (0.1, 0.1) writes (0, 0)`, () => {
    expect([Math.hypot(...DIAGONAL) > 0.2, Math.hypot(...CENTRED) < 0.2, Math.round(32_767 * DIAGONAL[0]), Math.round(32_767 * DIAGONAL[1])], 'the pairs\' lengths against 0.2, and round(32,767 × each axis)').toEqual([true, true, RADIAL.x, RADIAL.y]);
    none([
      ...stickFailures(sticks(radialStick, 'shape radial'), [RADIAL, { x: 0, y: 0 }], 'shape radial'),
      ...stickFailures(sticks(axisStick, 'shape axis').slice(0, 1), [AXIS], 'shape axis'),
    ], 'the radial and axis sticks');
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a radial shape that zeroes each axis inside the dead zone writes (9,830, 0) and fails, naming the entry`, () => {
    const entries = sticks(radialStick, `shape radial, planted ${PLANTED}`, PLANTED);
    caught(stickFailures(entries, [RADIAL, { x: 0, y: 0 }], `planted ${PLANTED}`), /\(0\.3, 0\.05\) at step 60 writes the entry \{control: moves, step 60, value \{"stick":"left","x":9830,"y":0\}\}, want \(9830, 1638\)/, `planted ${PLANTED}`);
  }, TIMEOUT);
});
