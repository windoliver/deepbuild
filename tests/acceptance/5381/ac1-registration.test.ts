import { describe, expect, it } from 'vitest';
import { AC1, TIMEOUT, contractsTake, openHost, paramsRefusal, registrationRefusal, rustReadings, sizeKindPackage } from './helpers.ts';

interface Bound { keyword: 'exclusiveMinimum' | 'exclusiveMaximum'; bound: number; field: string; outside: number[]; inside: number }

async function expectRefusedAtRegistrationOrHeldAlike(b: Bound): Promise<void> {
  const host = await openHost();
  const kind = `test.${b.field}`;
  const rule = { type: 'number', [b.keyword]: b.bound };
  const refusal = await registrationRefusal(host, sizeKindPackage(`test/${b.field}`, kind, b.field, rule, b.inside));
  if (refusal !== null) {
    expect(refusal, `the refusal at deep.registerJob names the keyword ${b.keyword}`).toContain(b.keyword);
    expect(refusal, `the refusal at deep.registerJob names the keyword's path, size then ${b.field}`).toMatch(new RegExp(`size\\W+(?:properties\\W+)?${b.field}\\b`));
    return;
  }
  for (const value of b.outside) {
    expect(paramsRefusal(host, kind, { size: { [b.field]: value } }), `${kind}, registered with ${b.keyword} ${b.bound}, took size.${b.field} ${value}`).not.toBeNull();
  }
  expect(paramsRefusal(host, kind, { size: { [b.field]: b.inside } }), `${kind} refused size.${b.field} ${b.inside}, inside ${b.keyword} ${b.bound}`).toBeNull();
  const name = `fixture.bound.${b.field}@1`;
  const values = [...b.outside, b.inside];
  const typescript = values.map((v) => (contractsTake(name, rule, v) ? 'taken' : 'refused'));
  expect(typescript, `the contracts registry in TypeScript on ${values.join(', ')} against ${b.keyword} ${b.bound}`).toEqual([...b.outside.map(() => 'refused'), 'taken']);
  expect(rustReadings(name, rule, values), `the generated Rust on ${values.join(', ')} against ${b.keyword} ${b.bound}`).toEqual(typescript);
}

describe(`${AC1} a job kind's params bound by exclusiveMinimum or exclusiveMaximum is refused at deep.registerJob or checked in TypeScript and Rust alike`, () => {
  it(`${AC1} a kind whose size.above has exclusiveMinimum 0 is refused at deep.registerJob naming the keyword and its path, or its params refuse 0 and -1 and take 0.5 in TypeScript and Rust alike`, async () => {
    await expectRefusedAtRegistrationOrHeldAlike({ keyword: 'exclusiveMinimum', bound: 0, field: 'above', outside: [0, -1], inside: 0.5 });
  }, TIMEOUT);

  it(`${AC1} a kind whose size.below has exclusiveMaximum 10 is refused at deep.registerJob naming the keyword and its path, or its params refuse 10 and 11 and take 9.5 in TypeScript and Rust alike`, async () => {
    await expectRefusedAtRegistrationOrHeldAlike({ keyword: 'exclusiveMaximum', bound: 10, field: 'below', outside: [10, 11], inside: 9.5 });
  }, TIMEOUT);
});
