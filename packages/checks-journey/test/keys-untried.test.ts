import fc from 'fast-check';
import { expect, it } from 'vitest';
import { keysFailure, keysSteps } from '../src/keys.ts';

const fact = fc.record({ stops: fc.integer({ min: 0, max: 9 }), reached: fc.boolean() }).map(({ stops, reached }) =>
  ({ locator: { role: 'button', name: 'Go' }, line: 3, stops, bound: 9, reached, key: reached ? ('Enter' as const) : null }));
const ran = fc.array(fc.record({ outcome: fc.constantFrom('passed', 'failed', 'overran', 'unrun', 'stopped'), keys: fc.array(fact, { maxLength: 3 }) }), { minLength: 1, maxLength: 6 })
  .map((rows) => rows.map((row, at) => ({ id: `s${at}`, ...row, target: { role: 'link', name: `step ${at}` }, failure: null })));

it('a keys run fails on the tried step with the most Tab stops that was missed, never on a step the walk did not try', () => {
  fc.assert(fc.property(ran, (rows) => {
    const tried = rows.filter((r) => r.outcome !== 'unrun' && r.outcome !== 'stopped');
    const missed = tried.filter((r) => r.outcome !== 'passed' || r.keys.some((k) => !k.reached));
    const stopsOf = (r: (typeof rows)[number]) => r.keys.reduce((n, k) => n + k.stops, 0);
    const failure = keysFailure('checkout', keysSteps(rows, new Map()));
    if (!missed.length) {
      expect(failure).toBeNull();
      return;
    }
    const named = /step (s\d+) was/.exec(failure?.message ?? '')?.[1];
    const most = Math.max(...missed.map(stopsOf));
    expect(missed.filter((r) => stopsOf(r) === most).map((r) => r.id)).toContain(named);
  }), { includeErrorInReport: true });
});
