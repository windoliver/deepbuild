import { describe, expect, test } from 'vitest';
import { AC, BESIDE_LEFT, CAR, HERO, PLANTS, lab, type Plant } from './fixtures.ts';
import {
  TIMEOUT, bakeCall, board, carEntry, caught, checkpointsOf, hashesOf, leave, moveOf, none, prebuild, run, seekDiffers, sittersOf, useTemp, type JsonObject,
} from './helpers.ts';

prebuild(['shipped']);
const temp = useTemp();

const STEPS = 2400;
const EVERY = 240;
const BOARD = 60;
const DRIVE: [number, number] = [120, 1320];
const LEAVE = 1920;
const WALK = 1980;
const world = (): JsonObject => lab({ riders: { [HERO]: BESIDE_LEFT }, checkpointEvery: EVERY });
const TRACK = [
  board(BOARD, HERO), carEntry(DRIVE[0], 'drive', 1500), carEntry(DRIVE[1], 'drive', 0), carEntry(DRIVE[1], 'brake', 6000),
  leave(LEAVE, HERO), moveOf(WALK, HERO, [1.5, 0, 0]),
];

function course(plant?: Plant) {
  const store = temp();
  const [reply] = run([bakeCall(world(), STEPS, TRACK, [HERO, CAR], { store, checkpoints: true })], plant);
  const straight = sittersOf(reply!, HERO, 'the straight run');
  const checkpoints = checkpointsOf(reply!).filter((c) => c < STEPS);
  const seeks = run(checkpoints.map((c) => ({ ...bakeCall(world(), STEPS, TRACK, [HERO, CAR]), call: 'seek', store, to: c, play: STEPS - c })), plant);
  const failures = checkpoints.flatMap((c, i) => seekDiffers(straight, hashesOf(reply!), c, seeks[i]!, HERO, STEPS));
  return { straight, checkpoints, failures };
}

describe(`${AC[4]} a run with a board, a drive, a leave and a walk seeks as it plays`, () => {
  test(`${AC[4]} the 2,400-step run gives the straight run's step hashes and states, seated spans included, seeked from each checkpoint`, () => {
    const c = course();
    expect(c.straight[BOARD + 1]!.seated, 'seated after the board').toBe(CAR);
    expect(c.straight[LEAVE + 1]!.seated, 'on foot after the leave').toBe(null);
    expect(c.checkpoints.filter((k) => c.straight[k]!.seated === CAR).length, 'checkpoints fall inside the seated span').toBeGreaterThanOrEqual(5);
    none(c.failures, 'the seeks from each checkpoint against the straight run');
  }, TIMEOUT);

  test(`${AC[4]} a planted checkpoint that leaves out seated (--planted ${PLANTS.checkpointDropsSeated}) fails, naming the first step that differs and the field`, () => {
    const c = course(PLANTS.checkpointDropsSeated);
    caught(c.failures, `--planted ${PLANTS.checkpointDropsSeated}`);
    expect(c.failures.some((f) => /first differs at step \d+, field \w+/.test(f)), `a failure names the first differing step and the field: ${c.failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
