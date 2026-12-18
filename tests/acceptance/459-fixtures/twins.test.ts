import { describe, expect, it } from 'vitest';
import { AC, FAITHFUL, SEVEN, TIMEOUT, allLightFixtures, arr, buildDeepShow, commitNumber, isObject, rowOf, runLane, show, shippedFixture, world, writeOracleSuite } from './helpers.ts';

describe(`${AC[5]} each of the seven oracle-lane fixtures has a planted twin that fails`, () => {
  it(`${AC[5]} against a qualified stub runner that matches ours, each of the seven passes its own run and its planted twin fails`, () => {
    const seven = SEVEN.map((name) => shippedFixture(name));
    for (const fixture of seven) {
      const twins = arr(fixture['twins'], `${String(fixture['name'])}'s twins`);
      expect(twins.length, `${String(fixture['name'])} has a planted twin`).toBeGreaterThan(0);
      for (const twin of twins) expect(isObject(twin) && typeof twin['name'] === 'string' && typeof twin['path'] === 'string' && 'value' in twin, `${String(fixture['name'])}'s twin ${show(twin)} names a fault`).toBe(true);
    }
    const w = world();
    writeOracleSuite(w, [...allLightFixtures(w, ['outside-1']), ...seven], [{ name: 'outside-1', kind: 'outside', stub: FAITHFUL('outside-1') }]);
    buildDeepShow();
    const record = runLane(w, 'oracle', commitNumber(10));
    for (const name of SEVEN) {
      const row = rowOf(record, name);
      expect(row['verdict'], `${name}'s own run passes against a stub that renders as ours does (${show(row, 1500)})`).toBe('PASS');
      const twins = arr(row['twins'], `${name}'s twins`);
      expect(twins.some((t) => isObject(t) && t['verdict'] === 'FAIL'), `${name} has a planted twin that fails (${show(twins)})`).toBe(true);
    }
  }, TIMEOUT);
});
