import { describe, expect, it } from 'vitest';
import { aloneWalk, flipsOf, heldIndices, heldWalk, HOLD, PALETTE, pixelsHash, recordedWalk } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, againstExpected, failsNaming, holdOf, none, printed, show, walkRun } from './helpers.ts';

const FIXTURE = {
  source: 'f5798519fece7105abb646c4ea3b5b699144b68c6f7e655cb36a794185db4d11',
  held: '05f7311569fd0b9c430c2eeb2e74d3d3698c761b920c5427fc544496c68811f4',
  alone: 'd3c933a07c45ea28ddb7e589eba630085b4dc9692ac7321d9a3dd41b13717d23',
  flips: { flips_alone: 1034, flips_held: 740 },
};

function fixtureHolds(): void {
  const { source } = recordedWalk();
  const { tie, edge } = heldIndices(source, PALETTE, HOLD);
  expect(
    [pixelsHash(source), pixelsHash(heldWalk()), pixelsHash(aloneWalk()), flipsOf(aloneWalk(), false), flipsOf(heldWalk(), false), tie > 1e-6, edge > 0.01],
    'the fixture: the recorded 24 frames, their expected held frames and the frames snapped each alone, pinned by pixel hash, their changes between neighbours, and no source pixel within 1e-6 of a tie or within 0.01 of the hold',
  ).toEqual([FIXTURE.source, FIXTURE.held, FIXTURE.alone, FIXTURE.flips.flips_alone, FIXTURE.flips.flips_held, true, true]);
}

describe(`${AC[1]} a recorded 24-frame result with noise of 3 codes snaps to the expected held frames`, () => {
  it(`${AC[1]} the recorded 24-frame walk, seeded noise of 3 codes on every channel, snaps to the fixture's 24 expected frames pixel for pixel, and made_by.hold records 740 changes held against 1,034 alone; each stored frame's hash is printed for the second machine`, async () => {
    fixtureHolds();
    const { r, frames, problems } = await walkRun();
    const found = [...problems, ...againstExpected(frames, heldWalk())];
    const hold = holdOf(r);
    if (hold?.['flips_held'] !== FIXTURE.flips.flips_held || hold?.['flips_alone'] !== FIXTURE.flips.flips_alone) found.push(`made_by.hold is ${show(hold)}, not ${show(FIXTURE.flips)}`);
    printed(AC[1], r, frames);
    none(found, 'the held walk');
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANTS.alone} snaps each frame on its own, differs from the expected frames and fails, naming frame.1 and the pixel (14, 13) where the sheen first flips`, async () => {
    fixtureHolds();
    const { frames, problems } = await walkRun(PLANTS.alone);
    failsNaming([...problems, ...againstExpected(frames, heldWalk())], /^frame\.1 differs from the expected frame first at \(14, 13\)/, `the walk under ${PLANTS.alone}`);
  }, TIMEOUT);
});
