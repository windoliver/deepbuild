import { describe, expect, it } from 'vitest';
import { TOOL, failsNaming, job, none, shaOf, show, statusOf, stored, type Json, type Outcome, type World } from '../125/jobs/helpers.ts';
import { drawingWorld } from '../2373/pixel/helpers.ts';
import { pixelsHash, unpng, type Frame } from '../2425/fixtures.ts';
import { againstExpected, deliversFrames, holdOf } from '../2425/helpers.ts';
import { frameNames, notDone } from '../2430/helpers.ts';
import { FLAT, PALETTE, aloneFlat, flipsAmong, heldFlat, loneCells, recordedFlat } from './fixtures.ts';

const CRITERION = '#5588.09daae8f';
const PLANT = 'reduce_each_frame_alone';
const PROMPT = 'flat shapes in a few tones: a figure in a two-tone shirt with a sheen down its middle steps in place';
const TIMEOUT = 3_600_000;
const FIXTURE = {
  source: '902558496f68921f3741b9e53ef5a485618780ce7443811b502727e6acfc8396',
  held: '3cace548ec9e56837d0f48a7b0ef52eb023852690fef28fdb3ca02e89baec124',
  alone: '4294d9ff3edc2a536edc65a0644c42765928de6a8aa0283da1ae4dc833f36a2b',
  flips: { flips_alone: 431, flips_held: 264 },
};

function fixtureHolds(): void {
  const [held, alone] = [heldFlat(), aloneFlat()];
  expect(
    [pixelsHash(recordedFlat().source), pixelsHash(held.frames), pixelsHash(alone.frames), flipsAmong(alone.frames), flipsAmong(held.frames), held.tie > 1e-6, held.edge > 0.01, [...held.cells, ...alone.cells].map(loneCells).every((n) => n === 0)],
    'the fixture: the recorded 12 flat frames, their expected held frames and the frames reduced each on its own, pinned by pixel hash, their changes between neighbours, no source pixel within 1e-6 of a tie or within 0.01 of the hold, and no lone cell for the lone passes to change',
  ).toEqual([FIXTURE.source, FIXTURE.held, FIXTURE.alone, FIXTURE.flips.flips_alone, FIXTURE.flips.flips_held, true, true, true]);
}

const flatArgs = (prompt: string): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL, inputs: [],
  params: JSON.stringify({ prompt, frames: FLAT.frames, size: [FLAT.cells, FLAT.cells], pixel: { cell: FLAT.cell, palette: PALETTE, from: 'flat' } }),
});

function storedFlipbook(w: World, r: Outcome, what: string): { frames: Frame[]; problems: string[] } {
  if (statusOf(r) !== 'done') return { frames: [], problems: [notDone(r, what)] };
  const frames: Frame[] = [];
  const problems: string[] = [];
  for (const name of frameNames(r)) {
    const bytes = stored(w, shaOf(r, name));
    if (bytes) frames.push(unpng(bytes));
    else problems.push(`${what}: the evidence store holds no ${name} under ${shaOf(r, name) || 'no hash'}`);
  }
  if (frames.length !== FLAT.frames && !problems.length) problems.push(`${what} stores ${frames.length} frames, not ${FLAT.frames}`);
  return { frames, problems };
}

async function flatFlipbookRun(plant?: string): Promise<{ r: Outcome; frames: Frame[]; problems: string[] }> {
  const w = await drawingWorld(plant);
  deliversFrames(w, { [PROMPT]: recordedFlat().bytes });
  const r = await job(w, flatArgs(PROMPT));
  const what = `the 12-frame flat drawing${plant ? ` under ${plant}` : ''}`;
  const kept = storedFlipbook(w, r, what);
  console.log(`${what}: ${kept.frames.map((_, k) => `frame.${k} ${shaOf(r, `frame.${k}`)}`).join(', ')}; all frames' pixels ${kept.frames.length ? pixelsHash(kept.frames) : 'none'}; made_by.hold ${show(holdOf(r))}; ${process.arch}-${process.platform}`);
  return { r, ...kept };
}

describe(`${CRITERION} a multi-frame flat drawing holds each source pixel's palette index before its cell majority`, () => {
  it(`${CRITERION} the recorded 12-frame flat result, seeded noise of 3 codes on every channel, asked with from: flat and hold left out, reduces to the fixture's 12 expected held frames pixel for pixel, and made_by.hold records 264 changes held against 431 alone; each stored frame's hash is printed for the second machine`, async () => {
    fixtureHolds();
    const { r, frames, problems } = await flatFlipbookRun();
    const found = [...problems, ...againstExpected(frames, heldFlat().frames)];
    const hold = holdOf(r);
    if (hold?.['flips_held'] !== FIXTURE.flips.flips_held || hold?.['flips_alone'] !== FIXTURE.flips.flips_alone) found.push(`made_by.hold is ${show(hold)}, not ${show(FIXTURE.flips)}, fewer flips held than alone`);
    none(found, 'the held flat flipbook');
  }, TIMEOUT);

  it(`${CRITERION} planted ${PLANT} reduces each frame on its own, differs from the expected held frames and fails, naming frame.1 and the cell (16, 6) where the sheen column first flips`, async () => {
    fixtureHolds();
    const { frames, problems } = await flatFlipbookRun(PLANT);
    failsNaming([...problems, ...againstExpected(frames, heldFlat().frames)], /^frame\.1 differs from the expected frame first at \(16, 6\)/, `the flat flipbook under ${PLANT}`);
  }, TIMEOUT);
});
