import { describe, it } from 'vitest';
import { firstNames } from '../944/helpers.ts';
import { AC, KART, KNOCK, TIMEOUT, WALKER, ask, bakeCall, gapTo, kartOf, knocksIn, meeting, none, prebuild, rowsOf, useTemp, type JsonObject, type Planted } from './helpers.ts';

prebuild();
const temp = useTemp();

const SPEED = 2;
const MEETS_AT = 60;
const STEPS = MEETS_AT + 120;

const hitAtTwo = (planted?: Planted): JsonObject => ask([bakeCall(meeting(temp(), { step: MEETS_AT, speed: SPEED }), STEPS)], planted)[0]!;

function stopFailures(reply: JsonObject): string[] {
  const rows = rowsOf(reply, 'the hit at 2 m/s');
  const knocks = knocksIn(rows).map((k) => `knocked is written at ${k.speed.toFixed(2)} m/s in step ${k.step}, under the ${String(KNOCK['speed'])} m/s that ${WALKER} is knocked at`);
  const car = kartOf(reply, STEPS + 1, 'the hit at 2 m/s');
  const met = rows.find((r) => r.kind === 'contact_begin' && [r.a, r.b].includes(KART) && [r.a, r.b].includes(WALKER));
  if (!met) return [...knocks, `${KART} never touches ${WALKER}`];
  const off = car.slice(met.step).findIndex((s) => Math.abs(gapTo(s.pos[2])) > 0.05);
  const last = car[STEPS]!.linear[2];
  return [
    ...knocks,
    ...(off >= 0 ? [`${KART} stands ${gapTo(car[met.step + off]!.pos[2]).toFixed(3)} m from ${WALKER} at step ${met.step + off}, not within 0.05 m of the contact of step ${met.step}`] : []),
    ...(Math.abs(last) > 0.05 ? [`${KART} still moves at ${last.toFixed(3)} m/s, ${STEPS - met.step} steps after it touched ${WALKER}`] : []),
  ];
}

describe(`${AC[2]} the same car at 2 m/s stops against the character body and knocks nobody down`, () => {
  it(`${AC[2]} at 2 m/s the car stops within 0.05 m of its contact with the character body, and no knocked is written`, () => {
    none(stopFailures(hitAtTwo()), 'the hit at 2 m/s');
  }, TIMEOUT);

  it(`${AC[2]} a planted knock with no speed floor (knock_without_floor) writes knocked at 2 m/s and fails, naming the speed`, () => {
    const planted: Planted = 'knock_without_floor';
    firstNames(stopFailures(hitAtTwo(planted)), /^knocked is written at (1\.9[5-9]|2\.0[0-5]) m\/s/, planted);
  }, TIMEOUT);
});
