import { describe, expect, it } from 'vitest';
import { readingsOf } from '../523/helpers.ts';
import { AC, DOOR, DOOR_HINGE_AT, HINGE, HINGE_TO_CENTRE, PLANTS, RATE, latchWorld, type Plant } from './fixtures.ts';
import { TIMEOUT, ask, firstNames, givenOf, givesOf, none, num, prebuild, rotate, seconds, show, statesOf, type JsonObject } from './helpers.ts';

prebuild();

const STEPS = 600;
const LOAD = 30 * 9.81 * HINGE_TO_CENTRE;
const OPENS = [-100, 0] as const;

function hung(torque: number, plant?: Plant): JsonObject {
  const [reply] = ask([{ call: 'bake', world: latchWorld(torque), steps: STEPS, track: [], frame_rate: `${RATE}/1`, read: [DOOR] }], plant);
  return reply!;
}
const angles = (reply: JsonObject, what: string): number[] => readingsOf(reply, 'angle', STEPS + 1, what).map((s) => s.value);

function hangingFailures(reply: JsonObject, what: string): string[] {
  const off = statesOf(reply, DOOR, STEPS + 1, what).map((s) => {
    const edge = rotate(s.rot, [-HINGE_TO_CENTRE, 0, 0]);
    return Math.hypot(...edge.map((x, k) => s.pos[k]! + x - DOOR_HINGE_AT[k]!));
  });
  const dropped = off.findIndex((d) => d > 0.01);
  const swing = angles(reply, what);
  const past = swing.findIndex((a) => a < OPENS[0] - 1 || a > OPENS[1] + 1);
  const gives = givesOf(reply, what);
  return [
    ...(dropped < 0 ? [] : [`joint ${HINGE}: the panel's hinged edge lies ${off[dropped]!.toFixed(3)} m from the hinge at ${seconds(dropped)}: it has dropped`]),
    ...(past < 0 ? [] : [`joint ${HINGE}: it stands at ${swing[past]!.toFixed(2)}° at ${seconds(past)}, past its open range [${OPENS.join('°, ')}°] by more than 1°`]),
    ...(Math.min(...swing) < -90 ? [] : [`joint ${HINGE}: it never swings past hanging straight down: its lowest is ${Math.min(...swing).toFixed(2)}°`]),
    ...(gives.length === 1 && gives[0]!.a === HINGE && gives[0]!.step === 1 ? [] : [`joint ${HINGE}: its give rows are ${JSON.stringify(gives.map((g) => g.raw))}, not one at step 1`]),
  ];
}

describe(`${AC[4]} a latched hinge holds under its torque and gives past it`, () => {
  it(`${AC[4]} latched at 0° with latch.torque 150, the 30 kg panel's 147.2 N·m is held for 600 steps and no give is written`, () => {
    const what = 'the latch at 150 N·m';
    const reply = hung(150);
    none(readingsOf(reply, 'load', STEPS + 1, what).slice(1).flatMap((s, k) => (Math.abs((s.torque ?? 0) - LOAD) <= 0.5 ? [] : [`joint ${HINGE} carries ${s.torque} N·m at step ${k + 1}, not ${LOAD.toFixed(1)}`])), 'the torque it carries');
    none(angles(reply, what).flatMap((a, k) => (Math.abs(a) <= 0.1 ? [] : [`joint ${HINGE} stands at ${a}° at step ${k}`])), 'the panel stays level');
    expect(givesOf(reply, what), 'no give is written').toEqual([]);
    expect(givenOf(reply, STEPS + 1, what).includes(true), 'the latch never reads as given').toBe(false);
  }, TIMEOUT);

  it(`${AC[4]} with latch.torque 140 it gives at its first step, writes give once, and swings within [−100°, 0°] by no more than 1°`, () => {
    const what = 'the latch at 140 N·m';
    const reply = hung(140);
    none(hangingFailures(reply, what), 'the panel once its latch has given');
    const [give] = givesOf(reply, what);
    expect(Math.abs(num(give!.raw['torque'], 'the give\'s torque') - LOAD), `the give's torque: ${show(give!.raw)}`).toBeLessThanOrEqual(0.5);
    expect(givenOf(reply, STEPS + 1, what), 'the latch reads as given from step 1 on').toEqual([false, ...Array.from({ length: STEPS }, () => true)]);
  }, TIMEOUT);

  it(`${AC[4]} (twin: ${PLANTS.latchDisablesJoint}) a latch that disables the joint drops the panel and fails, naming the joint`, () => {
    firstNames(hangingFailures(hung(140, PLANTS.latchDisablesJoint), PLANTS.latchDisablesJoint), /^joint hinge: the panel's hinged edge lies .* it has dropped$/, PLANTS.latchDisablesJoint);
  }, TIMEOUT);
});
