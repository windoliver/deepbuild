import { describe, expect, test } from 'vitest';
import {
  AC1, ANCHORS, BOARD_STEP, CAR, DISTANT, DRIVE_STEP, HERO, KEEPS_CAPSULE, RIDE_STEPS, RIVAL, ROAD, TIMEOUT, boardsOf, capsuleMet, caught, length,
  none, offTheSeat, prebuild, refusalsOf, runTo, seatedAsBoarded, sensedCar, sub, travelled, worldPoint,
} from './helpers.ts';

prebuild();

describe(`${AC1} a character body boards a parked four-wheeled car and rides in its seat, out of the world's collisions`, () => {
  test(`${AC1} from 1.0 m off exit_left it boards, and while the car drives 100 m its pose is the seat anchor's within 1 mm at every step and no contact or sensor row names its capsule`, () => {
    const ride = runTo(RIDE_STEPS);
    const parked = ride.car[BOARD_STEP]!;
    expect(length(parked.linear), 'the car is parked when it is boarded').toBeLessThan(0.01);
    expect(length(sub(ride.hero[BOARD_STEP]!.pos, worldPoint(parked, ANCHORS.exit_left))), 'the body boards from 1.0 m off exit_left').toBeCloseTo(1, 2);
    none([...seatedAsBoarded(ride.hero, BOARD_STEP), ...offTheSeat(ride), ...capsuleMet(ride)], 'the ride');
    expect(travelled(ride.car), 'the car drives 100 m').toBeGreaterThanOrEqual(ROAD);
    expect(sensedCar(ride.rows), 'the car itself is sensed at the gate its rider passes unsensed').toBeGreaterThan(0);
  }, TIMEOUT);

  test(`${AC1} a board from 3.0 m is refused far, and a second body boarding the same seat on the same step is refused taken`, () => {
    const { car, hero, rival, distant, rows } = runTo(DRIVE_STEP);
    expect(length(sub(distant[0]!.pos, worldPoint(car[0]!, ANCHORS.exit_left))), 'the far body stands 3.0 m off exit_left').toBeCloseTo(3, 2);
    expect(boardsOf(rows), 'one board is taken').toEqual([HERO]);
    expect(refusalsOf(rows), 'each other board is refused, naming both bodies').toEqual([[`${DISTANT} and ${CAR}`, 'far'], [`${CAR} and ${RIVAL}`, 'taken']]);
    expect([hero, rival, distant].map((p) => p.at(-1)!.seated), 'only the first body sits').toEqual([CAR, null, null]);
  }, TIMEOUT);

  test(`${AC1} a planted board that leaves the capsule in the world (${KEEPS_CAPSULE}) ends a step overlapping the chassis and fails, naming the step`, () => {
    const failures = capsuleMet(runTo(DRIVE_STEP, KEEPS_CAPSULE));
    caught(failures, KEEPS_CAPSULE);
    expect(failures[0]).toMatch(/^step \d+: contact_begin names hero and kart, its capsule overlapping the chassis$/);
  }, TIMEOUT);
});
