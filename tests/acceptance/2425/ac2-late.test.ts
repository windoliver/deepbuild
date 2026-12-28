import { describe, it } from 'vitest';
import { BUCKLE, BUCKLE_NEW, BUCKLE_OLD, HOLD, hexAt, type Frame } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, failsNaming, none, walkRun } from './helpers.ts';

function buckleProblems(frames: Frame[]): string[] {
  const out: string[] = [];
  frames.forEach((f, k) => {
    const want = k < BUCKLE.changesAt ? BUCKLE_OLD : BUCKLE_NEW;
    for (let y = BUCKLE.y; y < BUCKLE.y + BUCKLE.h; y++) for (let x = BUCKLE.x; x < BUCKLE.x + BUCKLE.w; x++) {
      if (hexAt(f, x, y) !== want) out.push(`frame.${k}'s buckle pixel (${x}, ${y}) is ${hexAt(f, x, y)}, not ${want}`);
    }
  });
  return out;
}

async function lateProblems(plant?: string): Promise<string[]> {
  const { frames, problems } = await walkRun(plant, { hold: HOLD });
  return [...problems, ...buckleProblems(frames)];
}

describe(`${AC[2]} a source that moves to another palette color changes at once`, () => {
  it(`${AC[2]} with hold 0.02, the buckle whose source moves from ${BUCKLE_OLD} to ${BUCKLE_NEW} between frame.6 and frame.7, ${BUCKLE_OLD} staying its second nearest there, is ${BUCKLE_OLD} up to frame.6 and ${BUCKLE_NEW} from frame.7 on`, async () => {
    none(await lateProblems(), 'the buckle');
  }, TIMEOUT);

  it(`${AC[2]} planted ${PLANTS.secondNearest} keeps ${BUCKLE_OLD} at frame.7, where it is still the second nearest, changes a frame late and fails naming frame.7`, async () => {
    failsNaming(await lateProblems(PLANTS.secondNearest), /^frame\.7's buckle pixel \(\d+, \d+\) is #a03c48, not #b8402e$/, `the buckle under ${PLANTS.secondNearest}`);
  }, TIMEOUT);
});
