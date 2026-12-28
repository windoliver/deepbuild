import { describe, expect, it } from 'vitest';
import {
  CRITERIA, GAP, TIMEOUT, admittedErrors, ask, bakeCall, bondsBroken, breaksOf, checkCall, doc, localOf, none, prebuild, rowBond, rowsOf, shotWallWorld,
  wallAsset,
} from './helpers.ts';

prebuild();
const ID = CRITERIA[7];
const STEPS = 240;

function aboveTheGap(): Set<string> {
  const f = wallAsset();
  const gap = f.pieces.filter((p) => (GAP as readonly string[]).includes(p.name));
  expect(gap.length, 'the wall holds its two bottom-centre pieces').toBe(2);
  const xs = gap.flatMap((p) => p.hull.map((q) => q[0]));
  const top = Math.max(...gap.flatMap((p) => p.hull.map((q) => q[1])));
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  return new Set(f.pieces.filter((p) => p.centroid[0] > lo && p.centroid[0] < hi && p.centroid[1] > top).map((p) => p.name));
}
const shotPiece = (key: string): boolean => key.split(' | ').some((p) => (GAP as readonly string[]).includes(p));

describe(`${ID} a 300-piece wall whose two bottom-centre pieces are shot out breaks above the gap under its own weight under stress loading and stays one body under contact loading`, () => {
  it(`${ID} under load: stress bonds above the gap break before any piece above it touches the ground`, () => {
    const above = aboveTheGap();
    expect(above.size, 'pieces stand above the gap').toBeGreaterThan(0);
    const w = doc(shotWallWorld('stress'));
    const [checked, baked] = ask([checkCall(w), bakeCall(w, STEPS, { every: STEPS })]);
    none(admittedErrors(checked, 'the stress-loaded wall'), 'the world is admitted');
    const breaks = breaksOf(baked, 'the stress-loaded wall');
    none(bondsBroken(breaks, wallAsset(), 'wall', 'the stress-loaded wall'), 'each break names a bond of the wall, once');
    const shot = breaks.filter((r) => shotPiece(rowBond(r)));
    expect(shot.length, 'the shots break the bottom-centre pieces\' bonds').toBeGreaterThan(0);
    const over = breaks.filter((r) => !shotPiece(rowBond(r)) && rowBond(r).split(' | ').some((p) => above.has(p)));
    expect(over.length, 'bonds of the pieces above the gap break').toBeGreaterThan(0);
    const landed = rowsOf(baked, 'the stress-loaded wall').filter((r) => r.kind === 'contact_begin' && [r.a, r.b].includes('ground') && [r.a, r.b].some((x) => x !== null && x !== 'ground' && above.has(localOf(x))));
    const touch = landed.length ? Math.min(...landed.map((r) => r.step)) : Infinity;
    const first = Math.min(...over.map((r) => r.step));
    expect(first, `the first bond above the gap breaks (step ${first}) before a piece above the gap touches the ground (step ${touch})`).toBeLessThan(touch);
  }, TIMEOUT);

  it(`${ID} under load: contact no bond breaks but those of the two pieces shot out`, () => {
    const w = doc(shotWallWorld('contact'));
    const [baked] = ask([bakeCall(w, STEPS, { every: STEPS })]);
    const breaks = breaksOf(baked, 'the contact-loaded wall');
    none(bondsBroken(breaks, wallAsset(), 'wall', 'the contact-loaded wall'), 'each break names a bond of the wall, once');
    expect(breaks.filter((r) => shotPiece(rowBond(r))).length, 'the shots break the bottom-centre pieces\' bonds').toBeGreaterThan(0);
    none(breaks.filter((r) => !shotPiece(rowBond(r))).map((r) => `step ${r.step}: ${rowBond(r)} breaks`), 'the rest of the wall stays one body');
  }, TIMEOUT);
});
