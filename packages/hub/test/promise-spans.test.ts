import fc from 'fast-check';
import { expect, it } from 'vitest';
import { dueOf } from '../src/promises.js';

const NOW = Date.UTC(2026, 0, 5, 10);
const UNIT_MS: [string[], number][] = [
  [['second', 'seconds', 'sec', 'secs', 's'], 1000],
  [['minute', 'minutes', 'min', 'mins', 'm'], 60_000],
  [['hour', 'hours', 'hr', 'hrs', 'h'], 3_600_000],
  [['day', 'days', 'd'], 86_400_000],
  [['week', 'weeks'], 604_800_000],
];
const unit = fc.constantFrom(...UNIT_MS.flatMap(([names, ms]) => names.map((name) => ({ name, ms }))));
const count = fc.oneof(fc.integer({ min: 0, max: 999 }), fc.integer({ min: 0, max: 9990 }).map((tenths) => tenths / 10));
const lead = fc.constantFrom('', 'about ', 'around ', 'roughly ', 'another ');

it('a span of time comes due that long from now, in every spelling of its unit (2000 cases, seed 120)', () => {
  fc.assert(fc.property(count, unit, lead, fc.constantFrom('', ' '), (n, u, about, gap) => {
    expect(dueOf(` I'll look again in ${about}${n}${gap}${u.name}`, NOW)).toBe(NOW + Math.round(n * u.ms));
  }), { seed: 120, numRuns: 2000 });
});

it('a bare number before a thing counts things and names no time (1000 cases, seed 120)', () => {
  const thing = fc.constantFrom('files', 'tests', 'lines', 'places', 'commits', 'more runs', 'of them');
  fc.assert(fc.property(fc.integer({ min: 1, max: 23 }), thing, (n, things) => {
    expect(dueOf(` I'll look at ${n} ${things}`, NOW)).toBeUndefined();
  }), { seed: 120, numRuns: 1000 });
});
