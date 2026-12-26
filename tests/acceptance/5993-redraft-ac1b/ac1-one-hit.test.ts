import { describe, expect, it } from 'vitest';
import { AC, AT_THE_POINT, CAR, COLUMNS, HALFWAY, PAST_THE_RADIUS, ROWS, SPEED, relaunchAt } from '../5993/fixtures.ts';
import {
  TIMEOUT, ask, bakeCall, blowsOf, dentedRun, dentsByTheRule, moved, none, numbersOf, obj, offTheRule, offsetsOf, prebuild, rowsOf, show, statesOf, undented,
  type JsonObject,
} from '../5993/helpers.ts';

prebuild();

const STEPS = 480;
const AGAIN = 240;
const TRACK = [relaunchAt(AGAIN)];
const CAR_KG = 1000;
const ONE_GRAM = 0.001;
const WHEELS = ['fl', 'fr', 'rl', 'rr'];
const READ_WITH_AND_WITHOUT_DENTS = ['shell', 'mass', ...WHEELS.map((n) => `wheel_${n}`), ...WHEELS.map((n) => `contact_${n}`)];

const seriesOf = (reply: JsonObject): JsonObject => obj(obj(reply['outputs'], 'outputs')['series'], 'outputs.series');
const contactsOf = (reply: JsonObject, what: string): string => JSON.stringify(rowsOf(reply, what).map((r) => r.raw));

function bodyDiffers(plain: JsonObject, dented: JsonObject): string[] {
  const [a, b] = [seriesOf(plain), seriesOf(dented)];
  const [want, got] = [statesOf(plain, CAR, STEPS + 1, 'the plain car'), statesOf(dented, CAR, STEPS + 1, 'the dented car')];
  const moves = want.findIndex((s, k) => JSON.stringify(s) !== JSON.stringify(got[k]));
  return [
    ...(moves < 0 ? [] : [`${CAR} moves otherwise with dents, first at step ${moves}`]),
    ...READ_WITH_AND_WITHOUT_DENTS.filter((id) => a[id] === undefined || JSON.stringify(a[id]) !== JSON.stringify(b[id])).map((id) => `the output ${id} reads otherwise with dents`),
    ...(contactsOf(plain, 'the plain car') === contactsOf(dented, 'the dented car') ? [] : ['the contacts and hits differ with dents']),
  ];
}
const massChanges = (masses: readonly number[]): string[] =>
  masses.flatMap((m, k) => (m === masses[0] ? [] : [`${CAR} reads ${m} kg at step ${k}, and ${masses[0]} kg before the hit`]));

describe(`${AC[1]} one hit at 10 m/s dents the bonnet by the rule and changes nothing else`, () => {
  it(`${AC[1]} the vertex at the hit point moves 0.070 m inward within 1 mm, one 0.175 m from it 0.0175 m and one past 0.35 m not at all; the body's shapes, mass and wheel rays read the same before and after, through a second crash`, () => {
    const what = 'the car at 10 m/s';
    const { seat, reply: plain } = undented({ speed: SPEED }, STEPS, TRACK);
    const struck = blowsOf(plain, statesOf(plain, CAR, STEPS + 1, 'the plain car'), 'the plain car')[0]!;
    expect(Math.abs(struck.speed - SPEED), `the car meets the wall at 10 m/s: ${struck.speed}`).toBeLessThan(0.05);

    const asked = [struck.step - 1, struck.step, AGAIN];
    const [dented] = ask([bakeCall(dentedRun({ speed: SPEED }, seat, STEPS, TRACK), asked)]);
    const offsets = offsetsOf(dented, asked, COLUMNS * ROWS, what);
    const blows = blowsOf(dented!, statesOf(dented!, CAR, STEPS + 1, what), what);
    none(offsets.get(struck.step - 1)!.flatMap((o, v) => (o.every((x) => x === 0) ? [] : [`vertex ${v} is dented by ${show(o)}`])), 'nothing is dented before the hit');
    none([struck.step, AGAIN].flatMap((step) => [
      ...moved(offsets.get(step)!, AT_THE_POINT, 0.07, step),
      ...HALFWAY.flatMap((v) => moved(offsets.get(step)!, v, 0.0175, step)),
      ...PAST_THE_RADIUS.flatMap((v) => moved(offsets.get(step)!, v, 0, step, 1e-9)),
      ...offTheRule(offsets.get(step)!, dentsByTheRule(seat, blows, step), step),
    ]), 'the bonnet after one hit');
    expect(blows.length, 'the car, launched again, hits the wall a second time').toBe(2);

    none(bodyDiffers(plain, dented!), 'the body with dents against the body without');
    const masses = numbersOf(dented!, 'mass', STEPS + 1, 'the dented car');
    none(massChanges(masses), 'the mass before and after the hits');
    expect(Math.abs(masses[0]! - CAR_KG), `the car weighs 1,000 kg to the gram: ${masses[0]} kg`).toBeLessThan(ONE_GRAM);
  }, TIMEOUT);
});
