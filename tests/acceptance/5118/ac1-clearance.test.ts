import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { AC, ARRIVAL, SPEED, arrivalTwin, firstPerPair, shipped, sweep, walk, walkway } from './walks.ts';

prebuild(() => { logicBin(); });

const ISSUE = { pair: 5, step: 117, wall: 'wall_east_north', within: 10 };

describe(`${AC[1]} a unit following each of #925's funnelled routes with follow keeps its centre the radius off every solid taller than the climb, swept per step, and a follow that moves on within arrival fails, naming the pair and the step`, () => {
  for (const key of ['rooms', 'blocks'] as const) {
    it(`${AC[1]} ${key === 'rooms' ? '#183\'s 12 × 12 m level' : 'the three-block level'}: units of the graph's radius following the 50 funnelled routes with nav.astar's follow at ${SPEED} m/s, arrival ${ARRIVAL} m, keep their centres at least the radius from every solid taller than the climb on every step`, async () => {
      const w = await walkway(key);
      const s = sweep(w, walk(w, shipped()));
      expect(s.unsettled, `${w.level.name}: every unit reaches its route's goal`).toEqual([]);
      expect(s.swept.map((n, i) => (n > 0 ? '' : `pair ${i}`)).filter(Boolean), `${w.level.name}: every pair has steps the sweep reads (skipped on jump and drop legs: ${s.skipped.reduce((a, b) => a + b, 0)})`).toEqual([]);
      expect(firstPerPair(s.near), `${w.level.name}: no unit's centre comes closer than the radius ${w.level.graph.radius} m to a solid taller than the climb`).toEqual([]);
    }, TIMEOUT);
  }

  it(`${AC[1]} a planted follow that moves on within arrival (nav.astar as it stood before #5118) brings a unit's centre inside the radius of a solid, and the sweep names the pair and the step: pair ${ISSUE.pair} on #183's level at ${ISSUE.wall} near step ${ISSUE.step}`, async () => {
    const w = await walkway('rooms');
    const s = sweep(w, walk(w, arrivalTwin()));
    expect(s.unsettled, 'the planted follow still brings every unit to its goal').toEqual([]);
    const named = firstPerPair(s.near);
    expect(named.length, 'the sweep fails the planted follow on at least one pair').toBeGreaterThan(0);
    const hit = s.near.filter((x) => x.pair === ISSUE.pair && x.solid === ISSUE.wall && Math.abs(x.step - ISSUE.step) <= ISSUE.within);
    expect(hit.length, `pair ${ISSUE.pair} comes inside the radius of ${ISSUE.wall} within ${ISSUE.within} steps of step ${ISSUE.step}: ${named.join('; ')}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
