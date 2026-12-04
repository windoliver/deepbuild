import { describe, expect, it } from 'vitest';
import { DOC, TIMEOUT, accessInput, chroma, criterion, failsNaming, hubOnce, lightness, runAccess } from './helpers.ts';
import { PICKUP_FROM_M, PICKUP_M, SIZE, TIERS, VFOV_DEG, fixture, projectedPx } from './fixtures.ts';

const CRITERION = 'A 0.15 m pickup seen from 18 m at a 60° vertical field of view projects about 8 px and fails, naming the item and the distance. A tier list whose tier 3 is duller than tier 2 fails, naming both';
const AC = criterion(8, CRITERION);
const hub = hubOnce();
const PICKUP_CLASSES = [
  { name: 'ground', items: 'ground', role: 'ground', shape: 'none', danger: false },
  { name: 'pickup', items: 'pickup', role: 'pickup', shape: 'none', danger: false },
];
const TIER_CLASSES = TIERS.map((t) => ({ name: t, items: t, role: t, shape: 'none', danger: false }));
const DULL = { tier_1: '#555555', tier_2: '#3b7dd8', tier_3: '#332255' };

describe(`${AC} pickups are big enough and tiers rise`, () => {
  it(`${AC} a 0.15 m pickup seen from 18 m at a 60° vertical field of view projects about 8 px and fails, naming the item and the distance`, async () => {
    const px = projectedPx(PICKUP_M, PICKUP_FROM_M, VFOV_DEG, SIZE[1]);
    expect(px, 'the pickup projects about 8 px at 1080p').toBeCloseTo(7.79, 1);
    expect(px, 'under min_px 12').toBeLessThan(12);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.pickup, { pickup: { size: PICKUP_M, distance: PICKUP_FROM_M } }).at, { classes: PICKUP_CLASSES }));
    failsNaming(r, null, [/\bpickup_gem\b/, /\b18(\.0+)? ?m\b/], 'the 0.15 m pickup at 18 m');
  }, TIMEOUT);

  it(`${AC} a tier list whose tier 3 is duller than tier 2 fails, naming both`, async () => {
    expect(chroma(DULL.tier_3) < chroma(DULL.tier_2) && lightness(DULL.tier_3) < lightness(DULL.tier_2), 'tier 3 is lower than tier 2 in both chroma and lightness').toBe(true);
    const r = await runAccess(await hub(), accessInput(fixture(DOC.dullTier, { look: DULL }).at, { classes: TIER_CLASSES, tiers: [...TIERS] }));
    failsNaming(r, null, [/\btier_2\b/, /\btier_3\b/], 'the tier list whose tier 3 is duller than tier 2');
  }, TIMEOUT);
});
