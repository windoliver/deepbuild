import { describe, expect, it } from 'vitest';
import { CRITERIA, PLANTED_AT, SHAPE_BODY, STEPS, TIMEOUT, VELOCITY_BODY, bake, nanRows, plant, said, withPlant, worldOf, type FixtureName } from './helpers.ts';

withPlant();
const ID = CRITERIA.once;
const CASES: [FixtureName, string][] = [['velocity-3d', VELOCITY_BODY], ['shape-3d', SHAPE_BODY]];

describe(`${ID} a disabled body's fault {kind: nan} is written at the step that disabled it, and not again`, () => {
  it(`${ID} steps ${PLANTED_AT + 1} to ${STEPS} hold no second fault {kind: nan} for ${VELOCITY_BODY} or ${SHAPE_BODY}: each writes one, at step ${PLANTED_AT}`, () => {
    const got = plant(CASES.map(([name]) => bake(worldOf(name), STEPS)));
    const told: string[] = [];
    const counts = CASES.map(([name, body], i) => {
      const rows = nanRows(got[i], `worlds/${name}.json`).filter((r) => r.a === body);
      const later = rows.filter((r) => r.step > PLANTED_AT).length;
      told.push(`${body} in worlds/${name}.json: ${rows.length} fault {kind: nan} rows over ${STEPS} steps, ${later} of them in steps ${PLANTED_AT + 1} to ${STEPS} (${said(rows)})`);
      return { body, count: rows.length, steps: rows.map((r) => r.step) };
    });
    expect(counts, `each body's count of fault {kind: nan} rows, which should be 1, at step ${PLANTED_AT}:\n  ${told.join('\n  ')}`)
      .toEqual(CASES.map(([, body]) => ({ body, count: 1, steps: [PLANTED_AT] })));
  },
  // deadline: the test build's first run after its build
  TIMEOUT);
});
