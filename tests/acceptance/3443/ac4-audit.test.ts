import { describe, expect, it } from 'vitest';
import { CRITERIA, PLANTED_AT, STEPS, TIMEOUT, VELOCITY_BODY, audit, bake, isObject, nanRows, plant, said, show, withPlant, worldOf } from './helpers.ts';

withPlant();
const ID = CRITERIA.audit;

describe(`${ID} physics.audit over the bake whose body's velocity went non-finite at step ${PLANTED_AT}`, () => {
  it(`${ID} the audit fails by its nan rule naming ${VELOCITY_BODY} and step ${PLANTED_AT}, and by nothing else`, () => {
    const w = worldOf('velocity-3d');
    const [audited, baked] = plant([audit(w, STEPS), bake(w, STEPS)]);
    const rows = said(nanRows(baked, 'worlds/velocity-3d.json'));
    expect([audited?.['ok'], audited?.['kind']], `the audit answers: ${show(audited)}`).toEqual([true, 'physics.audit']);
    const listed = audited?.['failures'];
    const failures = Array.isArray(listed) ? listed.filter(isObject) : [];
    const read = failures.map((f) => {
      const what = f['what'];
      const names = typeof what === 'string' && what.includes(VELOCITY_BODY) && what.includes(`step ${PLANTED_AT}`);
      return { rule: f['rule'], fault: f['fault'], id: f['id'], step: f['step'], names };
    });
    console.log(`physics.audit over worlds/velocity-3d.json, ${STEPS} steps: ${String(audited?.['verdict'])}, failures ${show(audited?.['failures'])}; the bake's fault {kind: nan} rows: ${rows}`);
    expect(
      { verdict: audited?.['verdict'], failures: read },
      `physics.audit over the bake answers ${show(audited?.['verdict'])} with failures ${show(audited?.['failures'])} (the bake's fault {kind: nan} rows: ${rows}); it should FAIL by its nan rule alone, naming ${VELOCITY_BODY} and step ${PLANTED_AT}`,
    ).toEqual({ verdict: 'FAIL', failures: [{ rule: 'faults', fault: 'nan', id: VELOCITY_BODY, step: PLANTED_AT, names: true }] });
  },
  // deadline: the test build's first run after its build
  TIMEOUT);
});
