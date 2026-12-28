import { describe, expect, it } from 'vitest';
import { runKit } from '../../../packages/conformance/src/index.ts';
import { AC, CONVEYOR, SPEED } from './fixtures.ts';
import {
  TIMEOUT, agree, agreeKit, agreeSpec, byDirection, caughtNaming, courseInput, failure, keepSpace, logicBin, names, none, prebuild, runFill, shown, stage, unitFrame,
  type Obj,
} from './helpers.ts';

prebuild(() => { logicBin(); });

const ONE_STEP = (SPEED + CONVEYOR) / 60 + 1e-9;

describe(`${AC[4]} controls.agree measures net of the no-input baseline`, () => {
  it(`${AC[4]} on a conveyor that carries the unit 1 m/s to its right, move +x still reads 4.00 m net of the baseline and passes`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('conveyor', { conveyor: true });
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, play)));
    const runs = byDirection(plays);
    expect([runs.has('baseline'), runs.has('move +x')], `controls.agree runs a baseline and move +x: ${shown(r)}`).toEqual([true, true]);
    const [base, right] = [unitFrame(runs.get('baseline')!).right, unitFrame(runs.get('move +x')!).right];
    expect(Math.abs(base - CONVEYOR), `with no input the conveyor carries the unit ${CONVEYOR.toFixed(2)} m to its right: ${base.toFixed(3)}`).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(right - (SPEED + CONVEYOR)), `move +x moves it ${(SPEED + CONVEYOR).toFixed(2)} m: ${right.toFixed(3)}`).toBeLessThanOrEqual(ONE_STEP);
    expect(Math.abs(right - base - SPEED), `net of the baseline, ${SPEED.toFixed(2)} m`).toBeLessThanOrEqual(ONE_STEP);
    expect(r.outcome, `controls.agree passes the conveyor piece: ${shown(r)}`).toBe('passed');
  }, TIMEOUT);

  it(`${AC[4]} a planted check in the plug-in's conformance kit that skips the baseline reads 5.00 m on the conveyor piece, reports controls.rate and fails the kit, naming the fixture`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('conveyor', { conveyor: true });
    const k = await agreeKit(s.pool);
    const wrong = await runFill(k.fill('skips-baseline'), agreeSpec(courseInput(at, play)));
    expect(wrong.outcome, `the check that skips the baseline fails the conveyor piece: ${shown(wrong)}`).toBe('failed');
    none(names(failure(wrong, 'controls.rate', 'the check that skips the baseline'), 'move', '+x', /(^|[^0-9.])5\.00 ?m($|[^/0-9A-Za-z])/), 'controls.rate');
    const report = await runKit(k.kit as never, k.fill('skips-baseline') as never, { parts: ['fixed'] }) as unknown as Obj;
    expect(report['verdict'], `the kit fails the check that skips the baseline: ${JSON.stringify(report['cases']).slice(0, 1500)}`).toBe('FAIL');
    expect(caughtNaming(report, (m, id) => k.fixtures.includes(id) && m.includes(id)).length, 'a failed case names its fixture').toBeGreaterThan(0);
  }, TIMEOUT);
});
