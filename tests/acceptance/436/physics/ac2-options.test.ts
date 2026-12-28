import { expect, it } from 'vitest';
import {
  AC, NAMED_OPTIONS, OMI_FIXTURE, TIMEOUT, laneWorld, obj, oracleOf, reasonOf, rowOf, runLane, said, sentRequests, shippedFixture, shippedImportFixtures,
  verdictOf, writeSuite, type JsonObject, type Plan,
} from './helpers.ts';

function importFixtures(): JsonObject[] {
  shippedFixture(OMI_FIXTURE);
  return shippedImportFixtures();
}

it(`${AC[2]} every shipped headless import check, ${OMI_FIXTURE} among them, sends the importer the name and node-type suffix options and the bake rate before each import and records the values it read back after`, () => {
  const fixtures = importFixtures();
  const w = laneWorld({});
  writeSuite(w, fixtures);
  const record = runLane(w);
  const imports = sentRequests(w).filter((r) => r['op'] === 'import');
  for (const fixture of fixtures) {
    const name = String(fixture['name']);
    const own = imports.filter((r) => r['fixture'] === name);
    expect(own.length, `${name} is imported`).toBeGreaterThan(0);
    for (const request of own) {
      const settings = obj(request['settings'], `the settings sent with ${name}`);
      for (const option of NAMED_OPTIONS) expect(Object.keys(settings), `${name}'s import is sent ${option}`).toContain(option);
    }
    const oracle = oracleOf(rowOf(record, name));
    const settings = obj(oracle['settings'], `${name}'s recorded settings`);
    const applied = obj(oracle['applied'], `${name}'s recorded values read back`);
    for (const option of NAMED_OPTIONS) expect(applied[option], `${name} read back ${option}`).toEqual(settings[option]);
  }
}, TIMEOUT);

it(`${AC[2]} planted writes-back-another-value and drops-an-option: an importer that writes back another value of, or drops, the name suffix option, the node-type suffix option or the bake rate leaves every shipped import check INCONCLUSIVE naming that option, never PASS`, () => {
  const fixtures = importFixtures();
  const stubs: [string, string, Plan][] = NAMED_OPTIONS.flatMap((option): [string, string, Plan][] => [
    ['writes-back-another-value', option, { other: [option] }],
    ['drops-an-option', option, { drops: [option] }],
  ]);
  for (const [twin, option, plan] of stubs) {
    const w = laneWorld(plan);
    writeSuite(w, fixtures);
    const record = runLane(w);
    for (const fixture of fixtures) {
      const row = rowOf(record, String(fixture['name']));
      expect(verdictOf(row), `${twin} on ${option}: ${String(fixture['name'])}: ${said(row)}`).toBe('INCONCLUSIVE');
      expect(reasonOf(row), `${twin} on ${option}: ${String(fixture['name'])} names the option`).toContain(option);
    }
  }
}, TIMEOUT);
