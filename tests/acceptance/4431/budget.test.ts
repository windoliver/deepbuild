import { describe, expect, it } from 'vitest';
import { EVENTS, PLANT, budgetVerdict, eventsReport, machine } from './helpers.ts';

const LONG = 5_400_000;

describe('AC2 UI-thread fold + list-patch time stays under 0.2 ms p95 per event on the 1,000-row list at 200 events a second', () => {
  it('AC2 the release build folds and patches each of 1,000 hub events in under 0.2 ms at p95', () => {
    const before = machine();
    const r = eventsReport({ release: true });
    const after = machine();
    expect(r.profile, 'the reading comes from a release build').toBe('release');
    expect(r.events.length, `the run fed ${EVENTS} events`).toBe(EVENTS);
    const m = { ...after, load: Math.max(before.load, after.load) };
    const v = budgetVerdict(r.events.map((e) => e.us), m);
    console.log(`READING ${v.reading}; load before ${before.load.toFixed(2)} after ${after.load.toFixed(2)}`);
    if (v.claim === 'INCONCLUSIVE') expect.fail(`INCONCLUSIVE: ${v.reading}; this is not a pass`);
    expect(v.claim, v.reading).toBe('PASS');
  }, LONG);

  it('AC2 the budget check does not pass the planted builder that rebuilds all 1,000 rows per event', () => {
    const r = eventsReport({ plant: PLANT.rebuildsEveryRow });
    const v = budgetVerdict(r.events.map((e) => e.us), { ...machine(), model: 'Mac17,10' });
    console.log(`READING planted ${PLANT.rebuildsEveryRow} (debug): ${v.reading}`);
    expect(v.claim, v.reading).not.toBe('PASS');
  }, LONG);
});
