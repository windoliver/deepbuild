import { describe, expect, it } from 'vitest';
import { AC, SIDE_CLIMB, SIDE_EXPECT, SIDE_RUN, SIDE_START, agreeFields } from './fixtures.ts';
import { TIMEOUT, agree, agreeSpec, byDirection, courseInput, failure, keepSide, logicBin, names, none, prebuild, shown, sideMoved, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const RUN_60 = 5.6;
const sideSpec = (at: string, play: Record<string, unknown>) => agreeSpec(courseInput(at, play as never), agreeFields(SIDE_EXPECT));

describe(`${AC[5]} controls.agree reads the side form`, () => {
  it(`${AC[5]} on a side piece whose brief says run 6 m/s and climb 2 m/s, move +x for 60 steps advances 5.60 m under the default feel, inside 5.40 to 6.60, −x as far back, and climb +y on the ladder rises at 2.00 m/s within 10%`, async () => {
    const s = await stage();
    const { at, play } = await keepSide('side');
    const { r, plays } = await agree(s, sideSpec(at, play));
    const runs = byDirection(plays);
    expect([runs.has('baseline'), runs.has('move +x'), runs.has('move -x'), runs.has('move +y')], `controls.agree runs a baseline, ±x and +y: ${shown(r)}`).toEqual([true, true, true, true]);
    const ahead = sideMoved(runs.get('move +x')!, SIDE_START).x;
    expect([ahead.toFixed(2), ahead >= SIDE_RUN * 0.9 && ahead <= SIDE_RUN * 1.1], `move +x advances ${RUN_60.toFixed(2)} m, inside 5.40 to 6.60: ${ahead.toFixed(3)}`).toEqual([RUN_60.toFixed(2), true]);
    expect(sideMoved(runs.get('move -x')!, SIDE_START).x.toFixed(2), '−x moves as far back').toBe((-RUN_60).toFixed(2));
    const climbed = sideMoved(runs.get('move +y')!, SIDE_START).y;
    expect(Math.abs(climbed - SIDE_CLIMB), `climb +y on the ladder rises ${SIDE_CLIMB.toFixed(2)} m in 1 s: ${climbed.toFixed(3)}`).toBeLessThanOrEqual(SIDE_CLIMB / 60 + 1e-9);
    expect(r.outcome, `controls.agree passes the side piece: ${shown(r)}`).toBe('passed');
  }, TIMEOUT);

  it(`${AC[5]} a planted side piece that drives the run from the stick's y fails controls.inert, naming move, +x and 0.000 m`, async () => {
    const s = await stage();
    const { at, play } = await keepSide('side-run-from-y', { runsFromY: true });
    const { r, plays } = await agree(s, sideSpec(at, play));
    const right = byDirection(plays).get('move +x');
    expect(right, `controls.agree runs move +x on the planted piece: ${shown(r)}`).toBeDefined();
    expect(sideMoved(right!, SIDE_START).x.toFixed(3), 'on +x the planted piece moves 0.000 m').toBe('0.000');
    expect(r.outcome, `controls.agree fails the planted piece: ${shown(r)}`).toBe('failed');
    none(names(failure(r, 'controls.inert', 'the run driven from the stick\'s y'), 'move', '+x', '0.000 m'), 'controls.inert');
  }, TIMEOUT);
});
