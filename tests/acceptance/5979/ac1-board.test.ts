import { describe, expect, test } from 'vitest';
import { AC, BESIDE_LEFT, BESIDE_RIGHT, CAR, FAR_LEFT, HERO, PLANTS, RIDER, STRAY, lab, type Plant } from './fixtures.ts';
import {
  TIMEOUT, bakeCall, board, carEntry, caught, flatApart, none, offTheSeat, posedOf, prebuild, rowOf, rowsNamingCapsule, rowsOf, run, show, sittersOf,
} from './helpers.ts';

prebuild(['shipped']);

const DRIVE_FROM = 12;
const STEPS = 1440;
const FORCE = 3000;
const TRAVEL = 100;

function seatedDrive(plant?: Plant) {
  const world = lab({ riders: { [HERO]: BESIDE_LEFT }, sensor: true });
  const [reply] = run([bakeCall(world, STEPS, [board(0, HERO), carEntry(DRIVE_FROM, 'drive', FORCE)], [HERO, CAR])], plant);
  const sitters = sittersOf(reply!, HERO, 'the seated drive');
  const cars = posedOf(reply!, CAR, 'the seated drive');
  return { sitters, cars, rows: rowsOf(reply!, 'the seated drive') };
}

describe(`${AC[1]} a character boards a parked car and rides its seat`, () => {
  test(`${AC[1]} boarded from 1.0 m, its pose is the seat's within 1 mm at every step of a 100 m drive and no contact or sensor row names its capsule; boards from 3.0 m and onto a taken seat are refused far and taken`, () => {
    const d = seatedDrive();
    expect(d.sitters.slice(1).filter((s) => s.seated !== CAR).length, 'the body is seated in the car from the step after its board on').toBe(0);
    const travelled = flatApart(d.cars[STEPS]!.pos, d.cars[DRIVE_FROM]!.pos);
    expect(travelled, `the car drives at least ${TRAVEL} m`).toBeGreaterThanOrEqual(TRAVEL);
    expect(rowOf(d.rows, 'sensor_enter', CAR, 'gate'), 'the car crosses the sensor across the road, so sensor rows are written').toBeDefined();
    none([...offTheSeat(d.sitters, d.cars, 1, HERO), ...rowsNamingCapsule(d.rows, HERO, DRIVE_FROM)], 'the seated body over the drive');

    const world = lab({ riders: { [HERO]: BESIDE_LEFT, [RIDER]: BESIDE_RIGHT, [STRAY]: FAR_LEFT } });
    const [reply] = run([bakeCall(world, 60, [board(0, STRAY), board(30, HERO), board(30, RIDER)], [HERO, RIDER, STRAY, CAR])]);
    const rows = rowsOf(reply!, 'the refused boards');
    const why = (id: string): unknown => rowOf(rows, 'board_refused', id, CAR)?.raw['why'];
    expect([why(STRAY), why(RIDER), why(HERO)], `the board from 3.0 m is refused far and the second board onto the seat taken: ${show(rows.filter((r) => r.kind.startsWith('board')).map((r) => r.raw))}`).toEqual(['far', 'taken', undefined]);
    expect([STRAY, RIDER, HERO].map((id) => sittersOf(reply!, id, 'the refused boards')[60]!.seated), 'only the first body to board is seated').toEqual([null, null, CAR]);
  }, TIMEOUT);

  test(`${AC[1]} a planted board that leaves the capsule in the world (--planted ${PLANTS.boardKeepsCapsule}) ends a step overlapping the chassis and fails, naming the step`, () => {
    const d = seatedDrive(PLANTS.boardKeepsCapsule);
    const failures = [...offTheSeat(d.sitters, d.cars, 1, HERO), ...rowsNamingCapsule(d.rows, HERO, DRIVE_FROM)];
    caught(failures, `--planted ${PLANTS.boardKeepsCapsule}`);
    expect(failures.some((f) => /at step \d+/.test(f)), `a failure names the step: ${failures.slice(0, 5).join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
