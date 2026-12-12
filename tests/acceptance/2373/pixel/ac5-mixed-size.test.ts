import { describe, expect, it } from 'vitest';
import { AC, PLANTS, WALK_PALETTE, coded, frameOf, gridHolds, nearestScaled, png, runsThrough, walk } from './walks.ts';

const ENLARGED = 'walk-uneven';

async function mixedSizeFails(plant?: string): Promise<string[]> {
  const scaled = nearestScaled(walk(), 4, 3.5);
  const first = frameOf(scaled, 1);
  const failures = await gridHolds([{ name: ENLARGED, bytes: png(scaled) }], WALK_PALETTE, 8, plant);
  const named = coded(failures, 'pixel.mixed_size').filter((f) => {
    if (!/\bframe 1\b/.test(f) || !/\b3\b/.test(f.replace(/\(\d+, \d+\)/g, ''))) return false;
    return [...f.matchAll(/\((\d+), (\d+)\)/g)].some(([, x, y]) => {
      const [px, py] = [Number(x), Number(y)];
      if (px >= first.width || py >= first.height) return false;
      const run = runsThrough(first, px, py);
      return run.row === 3 || run.column === 3;
    });
  });
  return named.length ? [] : [`pixel.grid doesn't fail the walk enlarged 3.5 times with pixel.mixed_size naming frame 1, a pixel (x, y) of a 3 px run in it and the length 3: ${failures.join(' | ') || 'it passes'}`];
}

describe(`${AC[5]} pixel.mixed_size fails art whose own pixel is larger than a stored pixel and uneven`, () => {
  it(`${AC[5]} the 4-frame walk enlarged 3.5 times by nearest sampling, its blocks 3 and 4 px, fails pixel.grid with pixel.mixed_size naming the first frame, a run and the length 3`, async () => {
    const found = await mixedSizeFails();
    expect(found, found.join('\n')).toEqual([]);
  });

  it(`${AC[5]} planted ${PLANTS.wholeBlocksOnly} holds only whole-block art to account, passes the walk enlarged 3.5 times and fails its fixture`, async () => {
    const found = await mixedSizeFails(PLANTS.wholeBlocksOnly);
    expect(found.length, `the planted check passes the walk enlarged 3.5 times, so the fixture fails: ${found.join(' | ') || 'it still fails the walk'}`).toBe(1);
  });
});
