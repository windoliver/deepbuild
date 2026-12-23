import { describe, expect, it } from 'vitest';
import { firstNames, statesById } from '../944/helpers.ts';
import { BONES } from '../944/rig.ts';
import {
  AC, DOLL, KART, MASS, PAIR_KINDS, TIMEOUT, WALKER, arr, ask, bakeCall, kartOf, kgOf, knocksIn, meeting, none, obj, prebuild, rowsOf, useTemp, type JsonObject, type Planted,
} from './helpers.ts';

prebuild();
const temp = useTemp();

const SPEED = 10;
const MEETS_AT = 60;
const LATER = 30;
const STEPS = MEETS_AT + 2 * LATER;
const WALK_ON: JsonObject = { step: MEETS_AT + LATER + 10, kind: 'move', target: WALKER, data: { velocity: [1, 0, 0] } };

const hitAtTen = (planted?: Planted): JsonObject => ask([bakeCall(meeting(temp(), { step: MEETS_AT, speed: SPEED }), STEPS, [WALK_ON])], planted)[0]!;
const speedAfter = (reply: JsonObject, step: number): number => kartOf(reply, STEPS + 1, 'the hit at 10 m/s')[step + LATER]!.linear[2];

const walkerAt = (reply: JsonObject): number[][] => arr(obj(reply['bodies'], 'the hit: bodies')[WALKER], `the hit: bodies.${WALKER}`).map((s, k) => arr(obj(s, `state ${k}`)['pos'], `state ${k}: pos`).map(Number));

function stillInTheWorld(reply: JsonObject, from: number): string[] {
  const named = rowsOf(reply, 'the hit').find((r) => r.step >= from && r.kind !== 'contact_end' && PAIR_KINDS.includes(r.kind) && [r.a, r.b].includes(WALKER));
  const at = walkerAt(reply);
  const moved = Math.hypot(...at[STEPS]!.map((x, i) => x - at[from]![i]!));
  return [
    ...(named ? [`${WALKER} is still in the world after it was knocked at step ${from}: a ${named.kind} row of step ${named.step} names ${named.a} and ${named.b}`] : []),
    ...(moved > 1e-9 ? [`${WALKER} is still in the world after it was knocked at step ${from}: it walked ${moved.toFixed(3)} m on`] : []),
  ];
}

function knockFailures(reply: JsonObject): string[] {
  const knocks = knocksIn(rowsOf(reply, 'the hit at 10 m/s'));
  if (!knocks.length) return [`knocked is never written as ${KART} meets ${WALKER} at ${SPEED} m/s`];
  const { step, speed, names } = knocks[0]!;
  const out = stillInTheWorld(reply, step);
  if (knocks.length > 1) out.push(`knocked is written ${knocks.length} times as ${KART} meets ${WALKER}, not once`);
  if (![KART, WALKER].every((id) => names.includes(id))) out.push(`the knocked row names ${JSON.stringify(names)}, not ${KART} and ${WALKER}`);
  if (!(Math.abs(speed - SPEED) <= 0.05)) out.push(`knocked is written at ${speed} m/s, not 10.00 ± 0.05`);
  const start = obj(obj(reply['ragdolls'], 'the hit: ragdolls')[DOLL], `the hit: ragdolls.${DOLL}`)['start'];
  if (start !== step && start !== step - 1) out.push(`the ragdoll ${DOLL} starts at ${String(start)}, not in step ${step}, in which ${WALKER} is knocked`);
  const car = speedAfter(reply, step);
  const doll = [...statesById(reply, BONES, STEPS + 1, 'the hit')].reduce((sum, [bone, states]) => sum + kgOf(bone) * states[step + LATER]!.linear[2], 0);
  const total = MASS * car + doll;
  if (!(Math.abs(total - 10_000) <= 200)) out.push(`${LATER} steps after the knock ${KART} holds ${(MASS * car).toFixed(0)} kg·m/s and ${DOLL} ${doll.toFixed(0)}, ${total.toFixed(0)} in all, not 10,000 within 2%`);
  if (!(car >= 8.4)) out.push(`${LATER} steps after the knock ${KART} is at ${car.toFixed(2)} m/s, not 8.4 or more`);
  return out;
}

describe(`${AC[1]} a 1,000 kg car at 10 m/s knocks a standing person of 80 kg down and shares its momentum with them`, () => {
  it(`${AC[1]} knocked is written once at 10.00 ± 0.05 m/s, the character body is out of the world from that step, and 30 steps later the car and the ragdoll hold 10,000 kg·m/s within 2% with the car at 8.4 m/s or more`, () => {
    none(knockFailures(hitAtTen()), 'the hit at 10 m/s');
  }, TIMEOUT);

  it(`${AC[1]} a planted world that keeps the character body kinematic (knock_keeps_character) stops the car under 1 m/s and fails, naming the body`, () => {
    const planted: Planted = 'knock_keeps_character';
    const reply = hitAtTen(planted);
    firstNames(knockFailures(reply), new RegExp(`^${WALKER} is still in the world`), planted);
    const step = knocksIn(rowsOf(reply, planted))[0]!.step;
    expect(speedAfter(reply, step), `${planted}: the car's speed along its heading ${LATER} steps after it meets ${WALKER}, m/s`).toBeLessThan(1);
  }, TIMEOUT);
});
