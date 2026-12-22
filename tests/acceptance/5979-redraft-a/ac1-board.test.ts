import { describe, expect, it } from 'vitest';
import {
  BOARD_STEP, CAR, DISTANT, DRIVE_STEPS, DRIVE_TRACK, HERO, ID, ONE_METRE_FROM_EXIT_LEFT, ONE_METRE_FROM_EXIT_LEFT_AHEAD, RIVAL,
  THREE_METRES_FROM_EXIT_LEFT, TIMEOUT, bakeRide, board, capsuleInTheWorld, caught, degreesTurned, distanceDriven, naming, none, offTheSeat,
  parkedCarWith, prebuild, refusals, seatedIn, sensorSaw, type Ride,
} from './helpers.ts';

prebuild();

const seatedDrive = (planted?: 'board_keeps_capsule'): Ride =>
  bakeRide(parkedCarWith({ [HERO]: ONE_METRE_FROM_EXIT_LEFT }, { road: true }), [HERO], DRIVE_STEPS, DRIVE_TRACK, 'the seated drive', planted);

describe(`${ID} a character body boards a parked car, rides in its seat out of the world's collisions, and a far or late board is refused`, () => {
  it(`${ID} boarding from 1.0 m of exit_left, it stays within 1 mm of the seat at every step of a 100 m drive, and no contact or sensor row names its capsule`, () => {
    const ride = seatedDrive();
    expect(distanceDriven(ride.car), 'the car drives 100 m').toBeGreaterThanOrEqual(100);
    expect(degreesTurned(ride.car), 'the car turns as it drives, so a seat held without its rotation shows').toBeGreaterThan(45);
    const seated = seatedIn(ride, HERO);
    expect(seated.findIndex((s) => s === CAR), 'the first state it sits in the car is the one its board writes').toBe(BOARD_STEP + 1);
    expect(seated.slice(BOARD_STEP + 1).every((s) => s === CAR), 'it sits in the car at every step of the drive').toBe(true);
    none(offTheSeat(ride, HERO, BOARD_STEP + 1, 0.001), 'its pose equals the seat anchor\'s within 1 mm at every step');
    expect(sensorSaw(ride.rows, CAR), 'the sensor across the road sees the car it sits in').toBe(true);
    none(capsuleInTheWorld(ride, HERO), 'no contact or sensor row names its capsule while it sits');
  }, TIMEOUT);

  it(`${ID} a board from 3.0 m is refused far, and the second of two boards of one seat on one step is refused taken`, () => {
    const people = { [HERO]: ONE_METRE_FROM_EXIT_LEFT, [RIVAL]: ONE_METRE_FROM_EXIT_LEFT_AHEAD, [DISTANT]: THREE_METRES_FROM_EXIT_LEFT };
    const track = [board(BOARD_STEP - 10, DISTANT), board(BOARD_STEP, RIVAL), board(BOARD_STEP, HERO)];
    const ride = bakeRide(parkedCarWith(people), Object.keys(people), 60, track, 'three boards of one seat');
    expect(refusals(ride.rows), 'board_refused rows, in step order').toEqual([
      { names: [CAR, DISTANT], why: 'far' },
      { names: [CAR, RIVAL], why: 'taken' },
    ]);
    const lastSeated = Object.fromEntries(Object.keys(people).map((id) => [id, seatedIn(ride, id).at(-1)]));
    expect(lastSeated, 'only the first of the two boards is taken').toEqual({ [HERO]: CAR, [RIVAL]: null, [DISTANT]: null });
  }, TIMEOUT);

  it(`${ID} (twin: board_keeps_capsule) a board that leaves the capsule in the world ends a step overlapping the chassis and fails, naming the step`, () => {
    const failures = capsuleInTheWorld(seatedDrive('board_keeps_capsule'), HERO);
    caught(failures, 'board_keeps_capsule');
    naming(failures, /^step \d+: hero's capsule ends the step \d+\.\d+ m inside the chassis/, 'board_keeps_capsule\'s failure names the step');
  }, TIMEOUT);
});
