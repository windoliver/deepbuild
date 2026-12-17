import { describe, expect, it } from 'vitest';
import { strip } from '../../195/sprites/helpers.ts';
import { AC, CELL, PLANTS, WALK_PALETTE, checksOf2px, coded, flatFrame, gridHolds, nearestScaled, png, walk, walkFrames } from './walks.ts';

const ENLARGED = 'walk-big';
const namesKOf4 = (f: string): boolean => f.includes(ENLARGED) && /\bk\s*=\s*4\b|\b4\s*[×x]\s*4\b/.test(f);

async function enlargedWalkFails(plant?: string): Promise<string[]> {
  const failures = await gridHolds([{ name: ENLARGED, bytes: png(nearestScaled(walk(), 4, 4)) }], WALK_PALETTE, CELL, plant);
  const upscaled = coded(failures, 'pixel.upscaled');
  return upscaled.some(namesKOf4) ? [] : [`pixel.grid doesn't fail the 4-frame walk enlarged 4 times with pixel.upscaled naming ${ENLARGED} and k = 4: ${failures.join(' | ') || 'it passes'}`];
}

describe(`${AC[4]} pixel.upscaled fails art stored at k times its own pixels`, () => {
  it(`${AC[4]} the 4-frame walk enlarged 4 times by nearest sampling fails pixel.grid with pixel.upscaled naming the asset and k = 4, while the same walk at its own size and a set holding one flat frame and one frame of 2 px checks among detailed walk frames pass`, async () => {
    const found = await enlargedWalkFails();
    const own = await gridHolds([{ name: 'walk', bytes: png(walk()) }], WALK_PALETTE, CELL);
    if (own.length) found.push(`pixel.grid fails the walk at its own size: ${own.join(' | ')}`);
    const [a, b, c, d] = walkFrames();
    const set = await gridHolds([{ name: 'walk-flat-checks', bytes: png(strip([a!, flatFrame(), b!, checksOf2px(), c!, d!])) }], WALK_PALETTE, CELL);
    if (set.length) found.push(`pixel.grid fails the set with one flat frame and one frame of 2 px checks among detailed frames: ${set.join(' | ')}`);
    expect(found, found.join('\n')).toEqual([]);
  });

  it(`${AC[4]} planted ${PLANTS.colorsAlphaSize} reads only colors, alpha and size, passes the enlarged walk and fails its fixture`, async () => {
    const found = await enlargedWalkFails(PLANTS.colorsAlphaSize);
    expect(found.length, `the planted check passes the walk enlarged 4 times, so the fixture fails: ${found.join(' | ') || 'it still fails the walk'}`).toBe(1);
  });
});
