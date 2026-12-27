import { describe, expect, it } from 'vitest';
import { AC, AT_THE_POINT, CAR, COLUMNS, HALFWAY, PAST_THE_RADIUS, PLANTS, ROWS, SPEED, relaunchAt, type Plant } from './fixtures.ts';
import {
  TIMEOUT, ask, bakeCall, blowsOf, dentedRun, dentsByTheRule, firstNames, moved, none, numbersOf, obj, offTheRule, offsetsOf, prebuild, rowsOf, show, statesOf,
  undented, type JsonObject,
} from './helpers.ts';

prebuild();

const COUNT = COLUMNS * ROWS;
const STEPS = 480;
const AGAIN = 240;
const TRACK = [relaunchAt(AGAIN)];

function oneHit(plant?: Plant) {
  const what = plant ?? 'the car at 10 m/s';
  const { seat, reply: plain } = undented({ speed: SPEED }, STEPS, TRACK);
  const [struck] = blowsOf(plain, statesOf(plain, CAR, STEPS + 1, 'the plain car'), 'the plain car');
  const asked = [struck!.step - 1, struck!.step, AGAIN];
  const [reply] = ask([bakeCall(dentedRun({ speed: SPEED }, seat, STEPS, TRACK), asked)], plant);
  const offsets = offsetsOf(reply, asked, COUNT, what);
  const blows = blowsOf(reply!, statesOf(reply!, CAR, STEPS + 1, what), what);
  const failures = [struck!.step, AGAIN].flatMap((step) => [
    ...moved(offsets.get(step)!, AT_THE_POINT, 0.07, step),
    ...HALFWAY.flatMap((v) => moved(offsets.get(step)!, v, 0.0175, step)),
    ...PAST_THE_RADIUS.flatMap((v) => moved(offsets.get(step)!, v, 0, step, 1e-9)),
    ...offTheRule(offsets.get(step)!, dentsByTheRule(seat, blows, step), step),
  ]);
  return { reply: reply!, plain, offsets, blows, struck: struck!, failures };
}

const WITHOUT_THE_FIELD = ['shell', 'mass', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'contact_fl', 'contact_fr', 'contact_rl', 'contact_rr'];
function bodyDiffers(plain: JsonObject, dented: JsonObject): string[] {
  const seriesOf = (r: JsonObject): JsonObject => obj(obj(r['outputs'], 'outputs')['series'], 'outputs.series');
  const [a, b] = [seriesOf(plain), seriesOf(dented)];
  const [want, got] = [statesOf(plain, CAR, STEPS + 1, 'the plain car'), statesOf(dented, CAR, STEPS + 1, 'the dented car')];
  const moves = want.findIndex((s, k) => show(s as unknown as JsonObject) !== show(got[k] as unknown as JsonObject));
  return [
    ...(moves < 0 ? [] : [`${CAR} moves otherwise with dents, first at step ${moves}`]),
    ...WITHOUT_THE_FIELD.filter((id) => a[id] === undefined || JSON.stringify(a[id]) !== JSON.stringify(b[id])).map((id) => `the output ${id} reads otherwise with dents`),
    ...(JSON.stringify(rowsOf(plain, 'the plain car').map((r) => r.raw)) === JSON.stringify(rowsOf(dented, 'the dented car').map((r) => r.raw)) ? [] : ['the contacts and hits differ with dents']),
  ];
}

describe(`${AC[1]} one hit at 10 m/s dents the bonnet by the rule and changes nothing else`, () => {
  it(`${AC[1]} the vertex at the hit point moves 0.070 m inward within 1 mm, one 0.175 m from it 0.0175 m and one past 0.35 m not at all; the body's shapes, mass and wheel rays read as they do with no dents, through a second crash`, () => {
    const run = oneHit();
    expect(Math.abs(run.struck.speed - SPEED), `the car meets the wall at 10 m/s: ${run.struck.speed}`).toBeLessThan(0.05);
    none(run.offsets.get(run.struck.step - 1)!.flatMap((o, v) => (o.every((x) => x === 0) ? [] : [`vertex ${v} is dented before the hit`])), 'nothing is dented before the hit');
    none(run.failures, 'the bonnet after one hit');
    expect(run.blows.length, 'the car, launched again, hits the wall a second time').toBe(2);
    none(bodyDiffers(run.plain, run.reply), 'the body with dents against the body without');
    none(numbersOf(run.reply, 'mass', STEPS + 1, 'the dented car').flatMap((m, k) => (m === 1000 ? [] : [`${CAR} reads ${m} kg at step ${k}`])), 'the car weighs 1,000 kg at every state');
  }, TIMEOUT);

  it(`${AC[1]} at 2.5 m/s it hits and nothing dents`, () => {
    const { seat } = undented({ speed: 2.5 }, AGAIN, []);
    const [reply] = ask([bakeCall(dentedRun({ speed: 2.5 }, seat, AGAIN, []), [AGAIN])]);
    const [blow] = blowsOf(reply!, statesOf(reply!, CAR, AGAIN + 1, 'the slow car'), 'the slow car');
    expect(Math.abs((blow?.speed ?? 0) - 2.5), `the slow car's hit row: ${show(blow as unknown as JsonObject)}`).toBeLessThan(0.05);
    none(offsetsOf(reply, [AGAIN], COUNT, 'the slow car').get(AGAIN)!.flatMap((o, v) => (o.every((x) => x === 0) ? [] : [`vertex ${v} is dented by ${show(o)}`])), 'no vertex moves');
  }, TIMEOUT);

  it(`${AC[1]} (twin: ${PLANTS.dentWorldDown}) a dent that moves vertices along the world's −Y fails, naming the vertex`, () => {
    firstNames(oneHit(PLANTS.dentWorldDown).failures, new RegExp(`^vertex ${AT_THE_POINT} of bonnet moves `), PLANTS.dentWorldDown);
  }, TIMEOUT);
});
