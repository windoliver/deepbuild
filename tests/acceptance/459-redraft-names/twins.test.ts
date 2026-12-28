import { describe, expect, it } from 'vitest';
import {
  AC, LIGHT_FIXTURES, SEVEN, TIMEOUT, arr, buildDeepShow, commitId, forTool, obj, oracleWorld, rowOf, runLane, shippedFixture,
  shippedSuite, show, toolSide,
} from './helpers.ts';

const TOOL = 'outside-1';

describe(`${AC[5]} each of the seven oracle-lane fixtures has a planted twin that fails`, () => {
  it(`${AC[5]} the shipped suite lists the seven by name, each over its own document with a planted twin, and against a stub that matches ours each one's own run passes while every twin fails`, () => {
    const shipped = shippedSuite();
    const seven = SEVEN.map((name) => shippedFixture(shipped, name));
    for (const fixture of seven) {
      const name = String(fixture['name']);
      const slug = name.slice('parity/oracle/'.length, -'.scene'.length);
      expect(arr(fixture['lanes'], `${name}'s lanes`), name).toContain('oracle');
      expect(fixture['document'], `${name}'s document`).toBe(`parity/oracle/${slug}.json`);
      const twins = arr(fixture['twins'], `${name}'s twins`).map((t) => obj(t, `a twin of ${name}`));
      expect(twins.length, `${name} has a planted twin`).toBeGreaterThan(0);
      for (const twin of twins) expect(typeof twin['name'] === 'string' && typeof twin['path'] === 'string' && 'value' in twin, `${name}'s twin ${show(twin)} names a fault`).toBe(true);
    }
    buildDeepShow();
    const fixtures = [...LIGHT_FIXTURES.map((name) => shippedFixture(shipped, name)), ...seven].map((f) => forTool(f, TOOL));
    const w = oracleWorld(shipped, fixtures, { [TOOL]: { kind: 'outside' } });
    const record = runLane(w, 'oracle', { commit: commitId(1) });
    for (const fixture of seven) {
      const name = String(fixture['name']);
      const row = rowOf(record, name);
      expect(toolSide(row, TOOL)['verdict'], `${name}'s own run against the matching stub: ${show(toolSide(row, TOOL), 2000)}`).toBe('PASS');
      const twins = arr(row['twins'], `${name}'s row's twins`).map((t) => obj(t, 'a twin'));
      expect(twins.map((t) => t['name']).sort(), name).toEqual(arr(fixture['twins'], 'twins').map((t) => obj(t, 'a twin')['name']).sort());
      for (const twin of twins) expect(twin['verdict'], `${name}'s twin ${String(twin['name'])}`).toBe('FAIL');
      expect(row['verdict'], show(row, 2000)).toBe('PASS');
    }
  }, TIMEOUT);
});
