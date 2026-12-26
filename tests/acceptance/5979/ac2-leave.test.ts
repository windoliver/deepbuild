import { describe, expect, test } from 'vitest';
import { AC, BEHIND_LEFT, BESIDE_LEFT, CAR, EXIT_RIGHT, HERO, PLANTS, WALLS, lab, type Plant } from './fixtures.ts';
import {
  TIMEOUT, anchorAt, bakeCall, board, carEntry, caught, flatApart, insideShapes, leave, none, posedOf, prebuild, rowOf, rowsOf, run, show, sittersOf, speedOf,
} from './helpers.ts';

prebuild(['shipped']);

const LEAVE = 60;
const STEPS = 90;
const AT_SPEED = 10;

function leaveBeside(walls: string[], plant?: Plant) {
  const world = lab({ riders: { [HERO]: BEHIND_LEFT }, walls });
  const [reply] = run([bakeCall(world, STEPS, [board(0, HERO), leave(LEAVE, HERO)], [HERO, CAR])], plant);
  const sitters = sittersOf(reply!, HERO, `the leave beside ${walls.join(' and ')}`);
  const cars = posedOf(reply!, CAR, `the leave beside ${walls.join(' and ')}`);
  return { sitters, cars, rows: rowsOf(reply!, 'the leave') };
}
const leftWall = { wall_left: WALLS['wall_left']! };

describe(`${AC[2]} leave takes the first clear exit, and is refused when none is clear or the car moves`, () => {
  test(`${AC[2]} beside a wall 0.2 m from its left side the body leaves at exit_right, grounded on the next step; with a wall on each side it is refused blocked and at 10 m/s refused moving, staying seated`, () => {
    const one = leaveBeside(['wall_left']);
    expect([one.sitters[LEAVE]!.seated, one.sitters[LEAVE + 1]!.seated], 'seated until the leave\'s step, on foot after it').toEqual([CAR, null]);
    const off = flatApart(one.sitters[LEAVE + 1]!.pos, anchorAt(one.cars[LEAVE + 1]!, EXIT_RIGHT));
    expect(off, `the body is put at exit_right: ${show(one.sitters[LEAVE + 1]!.pos)}`).toBeLessThanOrEqual(0.01);
    expect(one.sitters[LEAVE + 2]!.grounded, 'grounded on the next step').toBe(true);
    none(insideShapes(one.sitters, HERO, LEAVE + 1, leftWall), 'the body after the leave');

    const two = leaveBeside(['wall_left', 'wall_right']);
    expect(rowOf(two.rows, 'leave_refused', HERO, CAR)?.raw['why'], `the leave between two walls is refused blocked: ${show(two.rows.filter((r) => r.kind.startsWith('leave')).map((r) => r.raw))}`).toBe('blocked');
    expect(two.sitters.slice(1).filter((s) => s.seated !== CAR).length, 'it stays seated').toBe(0);

    const world = lab({ riders: { [HERO]: BESIDE_LEFT } });
    const driving = [board(0, HERO), carEntry(12, 'drive', 4000)];
    const [up] = run([bakeCall(world, 900, driving, [HERO, CAR])]);
    const k = posedOf(up!, CAR, 'the run up').findIndex((p) => speedOf(p) >= AT_SPEED);
    expect(k, 'the car reaches 10 m/s').toBeGreaterThan(0);
    const [moving] = run([bakeCall(world, k + 30, [...driving, carEntry(k, 'drive', 0), leave(k + 1, HERO)], [HERO, CAR])]);
    const speed = speedOf(posedOf(moving!, CAR, 'the moving leave')[k + 1]!);
    expect(speed, 'the car runs at 10 m/s on the leave\'s step').toBeGreaterThanOrEqual(9.5);
    expect(speed).toBeLessThanOrEqual(10.5);
    const rows = rowsOf(moving!, 'the moving leave');
    expect(rowOf(rows, 'leave_refused', HERO, CAR)?.raw['why'], `the leave at 10 m/s is refused moving: ${show(rows.filter((r) => r.kind.startsWith('leave')).map((r) => r.raw))}`).toBe('moving');
    expect(sittersOf(moving!, HERO, 'the moving leave').slice(1).filter((s) => s.seated !== CAR).length, 'it stays seated').toBe(0);
  }, TIMEOUT);

  test(`${AC[2]} a planted leave that takes the first exit (--planted ${PLANTS.leaveTakesFirstExit}) ends a step inside the wall and fails, naming the step and the shape`, () => {
    const one = leaveBeside(['wall_left'], PLANTS.leaveTakesFirstExit);
    const failures = insideShapes(one.sitters, HERO, LEAVE + 1, leftWall);
    caught(failures, `--planted ${PLANTS.leaveTakesFirstExit}`);
    expect(failures.some((f) => /at step \d+/.test(f) && f.includes('wall_left')), `a failure names the step and wall_left: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
