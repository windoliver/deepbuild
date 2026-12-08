import { describe, expect, test } from 'vitest';
import {
  AC, LIFT, OFFSET, PLANTS, TIMEOUT, caught, groundedThroughout, lowest, none, onPlate, plate, platformScene, posesOf, prebuild, rider, ridersOf, run,
  sceneBake, sunkBelowTop, topOf, walk, type Plant,
} from './helpers.ts';

prebuild(['shipped']);
const STEPS = 240;
const RISE = 1 / 120;
const scene = () => platformScene(rider(onPlate(0)), [plate(LIFT, [2, 2], [0, -0.1, 0], [[0, [0, -0.1, 0]], [2, [0, 1.9, 0]]])]);
const risen = (plant?: Plant) => {
  const [reply] = run([sceneBake(scene(), STEPS, [walk(0, [0, 0, 0])])], plant);
  return { rs: ridersOf(reply!, 'the rise'), lift: posesOf(reply!, LIFT, 'the rise') };
};

describe(`${AC[2]} a character body on a rising platform is carried up before its own move`, () => {
  test(`${AC[2]} on a platform rising at 1 m/s for 2 s its lowest point is never more than 1 mm below the platform's top plus its offset, and it reads grounded at every step`, () => {
    const { rs, lift } = risen();
    none([...sunkBelowTop(rs, lift, 'the risen body'), ...groundedThroughout(rs, 'the risen body')], 'the rise');
  }, TIMEOUT);

  test(`${AC[2]} a planted carry applied after the body's own move (${PLANTS.carryAfterMove}) leaves the capsule 8.3 mm, one step's rise, inside the platform and fails, naming the step`, () => {
    const { rs, lift } = risen(PLANTS.carryAfterMove);
    const failures = sunkBelowTop(rs, lift, 'the body carried after its move');
    caught(failures, PLANTS.carryAfterMove);
    const under = rs.map((r, k) => (k >= 1 ? topOf(lift[k]!) + OFFSET - lowest(r) : 0));
    const k = under.findIndex((u) => u > 0.001);
    expect(failures[0], `the failure names step ${k}`).toContain(`step ${k}`);
    const deepest = Math.max(...under);
    expect(Math.abs(deepest - RISE), `it lies ${(deepest * 1000).toFixed(2)} mm inside, one step's rise (8.3 mm) within 1 mm`).toBeLessThanOrEqual(0.001);
  }, TIMEOUT);
});
