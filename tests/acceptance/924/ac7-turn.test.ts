import { describe, expect, test } from 'vitest';
import {
  AC, PLANTS, TIMEOUT, across, caught, disk, none, offTheRadius, onPlate, platformScene, prebuild, rider, ridersOf, run, sceneBake, turnBetween, walk,
  yawOf, type Plant,
} from './helpers.ts';

prebuild(['shipped']);
const STEPS = 480;
const scene = () => platformScene(rider(onPlate(1.5)), [disk(2.5, [0, -0.1, 0], [[0, [0, 0, 0]], [4, [0, 360, 0]]])]);
const turned = (plant?: Plant) => ridersOf(run([sceneBake(scene(), STEPS, [walk(0, [0, 0, 0])])], plant)[0]!, 'the turn');

describe(`${AC[7]} a turning platform carries the body by its composed pose`, () => {
  test(`${AC[7]} standing 1.5 m from the axis of a disk turning at 90°/s about up, it stays within 1 cm of 1.5 m at every step of one turn, ends within 1 cm of where it started, and its heading turns with the disk and comes back within 0.1°`, () => {
    const rs = turned();
    const [start, half, end] = [rs[0]!, rs[STEPS / 2]!, rs[STEPS]!];
    const home = Math.hypot(end.pos[0] - start.pos[0], end.pos[2] - start.pos[2]);
    none([
      ...offTheRadius(rs, 1.5, 0.01, 'the turning body'),
      ...(home <= 0.01 ? [] : [`it ends ${(home * 100).toFixed(2)} cm from where it started`]),
      ...(Math.abs(turnBetween(start.rot, half.rot) - 180) <= 0.1 ? [] : [`after half a turn its heading has turned ${turnBetween(start.rot, half.rot).toFixed(3)}°, not 180° within 0.1°`]),
      ...(turnBetween(start.rot, end.rot) <= 0.1 ? [] : [`its heading ends ${turnBetween(start.rot, end.rot).toFixed(3)}° from where it started (yaw ${yawOf(start.rot).toFixed(3)} then ${yawOf(end.rot).toFixed(3)})`]),
    ], 'one turn');
  }, TIMEOUT);

  test(`${AC[7]} a planted carry by the tangential velocity at the body's point (${PLANTS.tangentialCarry}) moves it out to 1.5630 m after the turn and fails at step 78, the first more than 1 cm out, naming the step`, () => {
    const rs = turned(PLANTS.tangentialCarry);
    const failures = offTheRadius(rs, 1.5, 0.01, 'the body carried by tangential velocity');
    caught(failures, PLANTS.tangentialCarry);
    expect(failures[0], 'the failure names step 78').toContain('step 78 ');
    expect(Math.abs(across(rs[STEPS]!) - 1.563), `after the turn it stands ${across(rs[STEPS]!).toFixed(4)} m from the axis, 1.5630 within 1 mm`).toBeLessThanOrEqual(0.001);
  }, TIMEOUT);
});
