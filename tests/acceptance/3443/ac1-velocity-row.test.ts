import { describe, expect, it } from 'vitest';
import { BYSTANDER, CRITERIA, PLANTED_AT, STEPS, TIMEOUT, VELOCITY_BODY, bake, nanRows, plant, said, withPlant, worldOf } from './helpers.ts';

withPlant();
const ID = CRITERIA.velocity;

describe(`${ID} a dynamic body whose linear velocity is made non-finite between steps 10 and 11`, () => {
  it(`${ID} step ${PLANTED_AT}'s occurrence list holds one fault {kind: nan} whose a is ${VELOCITY_BODY}, and the body beside it writes none`, () => {
    const [reply] = plant([bake(worldOf('velocity-3d'), STEPS)]);
    const rows = nanRows(reply, 'worlds/velocity-3d.json');
    const named = rows.filter((r) => r.step === PLANTED_AT && r.a === VELOCITY_BODY);
    expect(named.length, `step ${PLANTED_AT} holds ${named.length} fault {kind: nan} rows whose a is ${VELOCITY_BODY}, not 1; the bake's fault {kind: nan} rows over ${STEPS} steps: ${said(rows)}`).toBe(1);
    expect(said(rows.filter((r) => r.a === BYSTANDER)), `${BYSTANDER}, whose state stays finite, writes no fault {kind: nan}`).toBe('none');
  },
  // deadline: the test build's first run after its build
  TIMEOUT);
});
