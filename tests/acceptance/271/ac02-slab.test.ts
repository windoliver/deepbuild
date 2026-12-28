import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeNav } from './helpers.ts';
import { UNDER, ledgeFaults, underSlabDrops } from './judges.ts';
import { ledgeLevel, linkParams } from './level.ts';

describe(`${AC[2]} the 2 m ledge with a slab over half its foot: nothing lands under the slab, drops reach the floor along the other half, and the slab's top walks to the ledge`, () => {
  it(`${AC[2]} no drop link from the ledge ends on a lower-floor cell under the slab whose underside is 1.7 m up, each row of the ledge along the other half drops to the lower floor, and walk links join the slab's top to the ledge both ways`, async () => {
    const g = await bakeNav(linkParams(), ledgeLevel(), 2);
    expect(ledgeFaults(g), 'the slab level holds the landing clearance, the drops and the walk links').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a planted baker that skips the test above the lower cell (skip_landing_clearance) adds a drop link to a cell under the slab and fails, naming the link`, async () => {
    const g = await bakeNav(linkParams(), ledgeLevel(), 2, 'skip_landing_clearance');
    const found = underSlabDrops(g);
    expect(found.length, 'the planted baker\'s graph holds a drop link from the ledge to a cell under the slab').toBeGreaterThan(0);
    expect(found[0], `the fault names the drop link and ${UNDER}`).toMatch(new RegExp(`^the drop link \\d+ from node \\d+ .* ends on ${UNDER}$`));
    expect(ledgeFaults(g)[0], 'the judge fails the planted baker on that link first').toBe(found[0]);
  }, TIMEOUT);
});
