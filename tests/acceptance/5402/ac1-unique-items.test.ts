import { describe, expect, it } from 'vitest';
import type { Schema } from '../../../packages/contracts/src/index.ts';
import { AC1, TIMEOUT, contractsReading, openHost, paramsRefusal, registrationRefusal, rustReadings, setKindPackage } from './helpers.ts';

type Reading = 'refused' | 'taken';
interface Shape { field: string; items: Schema; cases: [string, Reading][] }

async function expectRefusedAtRegistrationOrHeldAlike(s: Shape): Promise<void> {
  const host = await openHost();
  const kind = `test.${s.field}`;
  const rule: Schema = { type: 'array', items: s.items, uniqueItems: true };
  const distinct = s.cases.find(([, r]) => r === 'taken')![0];
  const refusal = await registrationRefusal(host, setKindPackage(`test/${s.field}`, kind, s.field, rule, JSON.parse(distinct)));
  if (refusal !== null) {
    expect(refusal, 'the refusal at deep.registerJob names the keyword uniqueItems').toContain('uniqueItems');
    expect(refusal, `the refusal at deep.registerJob names the keyword's path, set then ${s.field}`).toMatch(new RegExp(`set\\W+(?:properties\\W+)?${s.field}\\b`));
    return;
  }
  const expected = s.cases.map(([, r]) => r);
  const params = s.cases.map(([text]) => (paramsRefusal(host, kind, { set: { [s.field]: JSON.parse(text) } }) === null ? 'taken' : 'refused'));
  expect(params, `${kind}'s params check, registered with uniqueItems on set.${s.field}, on ${s.cases.map(([t]) => t).join(' ')}`).toEqual(expected);
  const name = `fixture.unique.${s.field}@1`;
  const typescript = s.cases.map(([text]) => contractsReading(name, rule, text));
  expect(typescript, `the contracts registry in TypeScript on ${s.cases.map(([t]) => t).join(' ')}`).toEqual(expected);
  expect(rustReadings(name, rule, s.cases.map(([text]) => text)), `the generated Rust on ${s.cases.map(([t]) => t).join(' ')}`).toEqual(expected);
}

describe(`${AC1} a job kind's params list marked uniqueItems is refused at deep.registerJob or checked by canonical JSON in TypeScript and Rust alike`, () => {
  it(`${AC1} a kind whose set.words is a uniqueItems list of strings is refused at deep.registerJob naming the keyword and its path, or refuses a repeated string, escaped or not, and takes distinct ones in TypeScript and Rust alike`, async () => {
    await expectRefusedAtRegistrationOrHeldAlike({
      field: 'words',
      items: { type: 'string' },
      cases: [['["a","b","a"]', 'refused'], ['["a","\\u0061"]', 'refused'], ['["a","A","b"]', 'taken'], ['[]', 'taken']],
    });
  }, TIMEOUT);

  it(`${AC1} a kind whose set.numbers is a uniqueItems list of numbers is refused at deep.registerJob naming the keyword and its path, or refuses one number written twice in any form and takes distinct ones in TypeScript and Rust alike`, async () => {
    await expectRefusedAtRegistrationOrHeldAlike({
      field: 'numbers',
      items: { type: 'number' },
      cases: [['[1,2,1]', 'refused'], ['[1,1.0]', 'refused'], ['[0.5,5e-1]', 'refused'], ['[1,1.5]', 'taken'], ['[1,2,3]', 'taken']],
    });
  }, TIMEOUT);

  it(`${AC1} a kind whose set.tallies is a uniqueItems list of maps is refused at deep.registerJob naming the keyword and its path, or refuses two maps with the same entries in another order and takes different maps in TypeScript and Rust alike`, async () => {
    await expectRefusedAtRegistrationOrHeldAlike({
      field: 'tallies',
      items: { type: 'object', propertyNames: { pattern: '^[a-z]+$' }, additionalProperties: { type: 'integer' } },
      cases: [['[{"a":1,"b":2},{"b":2,"a":1}]', 'refused'], ['[{"a":1},{"a":1,"b":2}]', 'taken'], ['[{"a":1},{"a":2}]', 'taken']],
    });
  }, TIMEOUT);

  it(`${AC1} a kind whose set.pairs is a uniqueItems list of lists is refused at deep.registerJob naming the keyword and its path, or refuses one list given twice and takes lists differing only in order in TypeScript and Rust alike`, async () => {
    await expectRefusedAtRegistrationOrHeldAlike({
      field: 'pairs',
      items: { type: 'array', items: { type: 'integer' } },
      cases: [['[[1,2],[1,2]]', 'refused'], ['[[1,2],[2,1]]', 'taken'], ['[[1],[1,1]]', 'taken']],
    });
  }, TIMEOUT);
});
