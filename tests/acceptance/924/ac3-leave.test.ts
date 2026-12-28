import { describe, expect, test } from 'vitest';
import {
  AC, DT, G, LIFT, PLANTS, TIMEOUT, caught, discreteHeights, jump, landedBehind, landingAfter, none, onPlate, peakAbove, plate, platformScene, posesOf,
  prebuild, rider, ridersOf, run, sceneBake, walk, type Key, type OnLeave, type Plant,
} from './helpers.ts';

prebuild(['shipped']);
const STEPS = 360;
const TAKE_OFF = 60;
const ALONG: Key[] = [[0, [0, -0.1, 0]], [3, [6, -0.1, 0]]];
const UP: Key[] = [[0, [0, -0.1, 0]], [2, [0, 1.9, 0]]];
const flight = (keys: Key[], onLeave: OnLeave, plant?: Plant) => {
  const [reply] = run([sceneBake(platformScene(rider(onPlate(0), onLeave), [plate(LIFT, [2, 2], [0, -0.1, 0], keys)]), STEPS, [walk(0, [0, 0, 0]), jump(TAKE_OFF)])], plant);
  return { rs: ridersOf(reply!, `the jump with ${onLeave}`), lift: posesOf(reply!, LIFT, `the jump with ${onLeave}`) };
};
const KEEP_BEHIND = 1.83;

describe(`${AC[3]} leaving a platform keeps its velocity, its upward part or nothing until landing`, () => {
  test(`${AC[3]} a 1 m jump off a platform moving +x at 2 m/s lands within 1 cm of the take-off point in the platform's frame with add_velocity, and 1.83 m behind it within 2 cm with keep`, () => {
    const added = flight(ALONG, 'add_velocity');
    const kept = flight(ALONG, 'keep');
    none([
      ...landedBehind(added.rs, added.lift, TAKE_OFF, 0, 0.01, 'add_velocity'),
      ...landedBehind(kept.rs, kept.lift, TAKE_OFF, KEEP_BEHIND, 0.02, 'keep'),
    ], 'the leaves off a platform moving +x');
  }, TIMEOUT);

  test(`${AC[3]} off a platform rising at 1 m/s the lowest point peaks 1.5252 m above take-off within 1 mm with add_upward and 1.0185 m with keep`, () => {
    const upward = Math.max(...discreteHeights(Math.sqrt(2 * G * 1) + 1, 200));
    expect(Math.abs(upward - 1.5252), `the discrete rule from √(2 × 9.81 × 1) + 1 m/s peaks at ${upward}`).toBeLessThan(5e-5);
    const peaks = { add_upward: peakAbove(flight(UP, 'add_upward').rs, TAKE_OFF), keep: peakAbove(flight(UP, 'keep').rs, TAKE_OFF) };
    none([
      ...(Math.abs(peaks.add_upward - 1.5252) <= 0.001 ? [] : [`add_upward: the lowest point peaks ${peaks.add_upward.toFixed(5)} m above take-off, not 1.5252 within 1 mm`]),
      ...(Math.abs(peaks.keep - 1.0185) <= 0.001 ? [] : [`keep: the lowest point peaks ${peaks.keep.toFixed(5)} m above take-off, not 1.0185 within 1 mm`]),
    ], 'the leaves off a rising platform');
  }, TIMEOUT);

  test(`${AC[3]} a planted leave that adds the platform's velocity on one step only (${PLANTS.leaveAddsOnce}) lands 1.82 m behind with add_velocity and fails, naming the step`, () => {
    const { rs, lift } = flight(ALONG, 'add_velocity', PLANTS.leaveAddsOnce);
    const failures = landedBehind(rs, lift, TAKE_OFF, 0, 0.01, 'add_velocity');
    caught(failures, PLANTS.leaveAddsOnce);
    const land = landingAfter(rs, TAKE_OFF);
    expect(failures[0], `the failure names the landing step ${land}`).toContain(`step ${land}`);
    const behind = (rs[TAKE_OFF]!.pos[0] - lift[TAKE_OFF]!.pos[0]) - (rs[land]!.pos[0] - lift[land]!.pos[0]);
    expect(Math.abs(behind - 1.82), `it lands ${behind.toFixed(4)} m behind, 1.82 within 2 cm and one step's travel at 2 m/s, since the base reads grounded one step before the 110-step discrete flight ends`).toBeLessThanOrEqual(0.02 + 2 * DT);
  }, TIMEOUT);
});
