import { describe, expect, it } from 'vitest';
import { AC, AT_THE_POINT, CAR, COLUMNS, HALFWAY, PAST_THE_RADIUS, ROWS, SPEED, relaunchAt } from '../5993/fixtures.ts';
import { TIMEOUT, ask, bakeCall, blowsOf, dentedRun, dentsByTheRule, moved, none, offTheRule, offsetsOf, prebuild, statesOf, undented } from '../5993/helpers.ts';
import { bodyDiffers, massChanges } from './body.ts';

prebuild();

const COUNT = COLUMNS * ROWS;
const STEPS = 480;
const AGAIN = 240;
const TRACK = [relaunchAt(AGAIN)];

describe(`${AC[1]} one hit at 10 m/s dents the bonnet by the rule and changes nothing else`, () => {
  it(`${AC[1]} the vertex at the hit point moves 0.070 m inward within 1 mm, one 0.175 m from it 0.0175 m and one past 0.35 m not at all; the body's shapes, mass and wheel rays read the same before and after, and as they do with no dents, through a second crash`, () => {
    const what = 'the car at 10 m/s';
    const { seat, reply: plain } = undented({ speed: SPEED }, STEPS, TRACK);
    const [struck] = blowsOf(plain, statesOf(plain, CAR, STEPS + 1, 'the plain car'), 'the plain car');
    const asked = [struck!.step - 1, struck!.step, AGAIN];
    const [reply] = ask([bakeCall(dentedRun({ speed: SPEED }, seat, STEPS, TRACK), asked)]);
    const offsets = offsetsOf(reply, asked, COUNT, what);
    const blows = blowsOf(reply!, statesOf(reply!, CAR, STEPS + 1, what), what);

    expect(Math.abs(struck!.speed - SPEED), `the car meets the wall at 10 m/s: ${struck!.speed}`).toBeLessThan(0.05);
    none(offsets.get(struck!.step - 1)!.flatMap((o, v) => (o.every((x) => x === 0) ? [] : [`vertex ${v} is dented before the hit`])), 'nothing is dented before the hit');
    none([struck!.step, AGAIN].flatMap((step) => [
      ...moved(offsets.get(step)!, AT_THE_POINT, 0.07, step),
      ...HALFWAY.flatMap((v) => moved(offsets.get(step)!, v, 0.0175, step)),
      ...PAST_THE_RADIUS.flatMap((v) => moved(offsets.get(step)!, v, 0, step, 1e-9)),
      ...offTheRule(offsets.get(step)!, dentsByTheRule(seat, blows, step), step),
    ]), 'the bonnet after one hit');
    expect(blows.length, 'the car, launched again, hits the wall a second time').toBe(2);
    none(bodyDiffers(plain, reply!, STEPS + 1), 'the body with dents against the body without');
    none(massChanges(reply!, STEPS + 1, 'the dented car'), 'the mass reads the same before and after');
  }, TIMEOUT);
});
