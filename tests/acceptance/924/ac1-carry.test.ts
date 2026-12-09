import { describe, expect, test } from 'vitest';
import {
  AC, LIFT, PLANTS, TIMEOUT, caught, firstAirborne, groundedThroughout, none, onPlate, plate, platformScene, posesOf, prebuild, rider, ridersOf, run,
  sceneBake, walk, type Plant,
} from './helpers.ts';

prebuild(['shipped']);
const STEPS = 360;
const scene = () => platformScene(rider(onPlate(0)), [plate(LIFT, [2, 2], [0, -0.1, 0], [[0, [0, -0.1, 0]], [3, [6, -0.1, 0]]])]);
const carried = (plant?: Plant) => {
  const [reply] = run([sceneBake(scene(), STEPS, [walk(0, [0, 0, 0])])], plant);
  return { rs: ridersOf(reply!, 'the carry'), lift: posesOf(reply!, LIFT, 'the carry') };
};

describe(`${AC[1]} a character body standing on a kinematic platform moving +x is carried with it`, () => {
  test(`${AC[1]} standing with a move of 0 on a 4 x 4 m platform moving +x at 2 m/s for 3 s at 120 Hz, it ends 6.00 m along within 1 cm and reads grounded at every step`, () => {
    const { rs } = carried();
    const end = rs[STEPS]!.pos[0];
    none([...groundedThroughout(rs, 'the carried body'), ...(Math.abs(end - 6) <= 0.01 ? [] : [`it ends ${end.toFixed(4)} m along, not 6.00 within 1 cm`])], 'the carry');
  }, TIMEOUT);

  test(`${AC[1]} a planted controller without carry (${PLANTS.noCarry}) is left behind, falls off the platform's edge and fails, naming the first step it read airborne`, () => {
    const { rs, lift } = carried(PLANTS.noCarry);
    const failures = groundedThroughout(rs, 'the body without carry');
    caught(failures, PLANTS.noCarry);
    const k = firstAirborne(rs);
    expect(failures[0], `the failure names step ${k}`).toContain(`step ${k}`);
    expect([Math.abs(rs[k]!.pos[0]) < 0.1, rs[k]!.pos[0] < lift[k]!.pos[0] - 1.6], `at step ${k} it stands where it started, behind the platform's back edge (body x ${rs[k]!.pos[0]}, platform x ${lift[k]!.pos[0]})`).toEqual([true, true]);
  }, TIMEOUT);
});
