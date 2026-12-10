import { describe, expect, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { onReferenceMac, writeMap } from '../3257/helpers.ts';
import { AC, SHARE, fenceCounts, headOn, off, points, sharesOver, useBase, type View } from './helpers.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const PX = Array.from({ length: 65 }, (_, k) => 256 * 2 ** (-k / 16));
const VIEWS: View[] = PX.map((px) => ({ name: `the fence at ${px.toFixed(1)} px`, pose: headOn(px) }));
const listed = (shares: readonly number[]): string => shares.map((s, k) => `${PX[k]!.toFixed(1)} px ${points(s)}`).join(', ');

function distanceFaults(shares: readonly number[]): string[] {
  const each = shares.flatMap((s, k) => {
    const within = PX[k]! >= 64 ? 0.04 : 0.06;
    return off(s, SHARE, within) ? [`at ${PX[k]!.toFixed(1)} px across the object-ID pass keeps ${points(s)} of the square's px, not ${points(SHARE)} within ${100 * within} points`] : [];
  });
  const mean = shares.reduce((a, b) => a + b, 0) / shares.length;
  return off(mean, SHARE, 0.01) ? [...each, `the mean of the ${shares.length} distances is ${points(mean)}, not ${points(SHARE)} within 1 point`] : each;
}

function measured(twin?: 'mask_cutoff_fixed'): { opaque: number[]; shares: (b: string) => number[] } {
  const map = writeMap(dir(), 'fence', fence());
  const opaque = fenceCounts(bin(), dir(), null, VIEWS);
  return { opaque, shares: (b) => sharesOver(b, dir(), map, VIEWS, opaque, twin) };
}

describe(`${AC[1]} the fence keeps its share between octave distances`, () => {
  it(`${AC[1]} at the 65 distances from 256 to 16 px the object-ID pass keeps 23.4% within 4 points from 64 px up, within 6 below, and within 1 point on average, where the merge base strays`, () => {
    onReferenceMac();
    const m = measured();
    const before = m.shares(base());
    console.log(`${AC[1]}: the merge base keeps ${listed(before)}`);
    expect(distanceFaults(before).length, 'the merge base misses the criterion somewhere, so the fixture sees the change').toBeGreaterThan(0);
    const after = m.shares(bin());
    console.log(`${AC[1]}: this checkout keeps ${listed(after)}`);
    none(distanceFaults(after), 'the fence\'s share at the 65 distances');
  }, TIMEOUT);

  it(`${AC[1]} a planted test at one fixed cutoff fails, naming the distance`, () => {
    onReferenceMac();
    const m = measured('mask_cutoff_fixed');
    const planted = m.shares(bin());
    console.log(`${AC[1]}: the planted fixed cutoff keeps ${listed(planted)}`);
    failsNaming(distanceFaults(planted), [/^at \d+\.\d px across/], 'the planted fixed cutoff (mask_cutoff_fixed)');
  }, TIMEOUT);
});
