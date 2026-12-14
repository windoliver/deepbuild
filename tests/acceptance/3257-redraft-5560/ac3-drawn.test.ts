import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useDir, useGpu } from '../1634/helpers.ts';
import { FENCE_SHARE, fence } from '../3257/chains.ts';
import { AC, FAR, drawnShares, points, useBase, writeMap } from '../3257/helpers.ts';
import { requireReferenceMac } from './machine.ts';

const bin = useGpu();
const base = useBase();
const dir = useDir();
const listed = (shares: readonly number[]): string => shares.map((s, i) => `${FAR[i]!.px} px ${points(s)}`).join(', ');

describe(`${AC[3]} the fence square keeps its share as it recedes`, () => {
  it(`${AC[3]} the object-ID pass keeps within 3 points of 23.4% of the square's px at 256, 128, 64 and 32 px across, where the merge base keeps no pixel at 32 px`, () => {
    requireReferenceMac();
    const map = writeMap(dir(), 'fence', fence());
    const before = drawnShares(base(), dir(), map);
    console.log(`${AC[3]}: the merge base's square keeps ${listed(before)}`);
    expect(before.at(-1), 'the merge base\'s square at 32 px keeps no pixel').toBe(0);
    const after = drawnShares(bin(), dir(), map);
    console.log(`${AC[3]}: this square keeps ${listed(after)}`);
    none(after.flatMap((s, i) => (Math.abs(s - FENCE_SHARE) <= 0.03 ? [] : [`at ${FAR[i]!.px} px across the object-ID pass keeps ${points(s)} of the square's px, not ${points(FENCE_SHARE)} within 3 points`])), 'the fence square\'s drawn shares');
  }, TIMEOUT);
});
