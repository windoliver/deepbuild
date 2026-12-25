import { describe, expect, test } from 'vitest';
import { AC, BESIDE_LEFT, CAR, HERO, PLANTS, lab, type Plant } from './fixtures.ts';
import { TIMEOUT, bakeCall, board, caught, jumpOf, moveOf, none, offTheSeat, posedOf, prebuild, run, sittersOf } from './helpers.ts';

prebuild(['shipped']);

const STEPS = 240;
const TRACK = [board(0, HERO), moveOf(30, HERO, [2, 0, 0]), jumpOf(60, HERO), moveOf(90, HERO, [0, 0, -3]), jumpOf(120, HERO, 2), moveOf(150, HERO, [0, 0, 0])];

function seatedInputs(plant?: Plant) {
  const [reply] = run([bakeCall(lab({ riders: { [HERO]: BESIDE_LEFT } }), STEPS, TRACK, [HERO, CAR])], plant);
  const sitters = sittersOf(reply!, HERO, 'the seated body under move and jump');
  return { sitters, failures: offTheSeat(sitters, posedOf(reply!, CAR, 'the seated body under move and jump'), 1, HERO) };
}

describe(`${AC[3]} move and jump entries sent to a seated body change nothing`, () => {
  test(`${AC[3]} moves and jumps sent to the seated body leave its pose at the seat's at every step`, () => {
    const s = seatedInputs();
    expect(s.sitters.slice(1).filter((x) => x.seated !== CAR).length, 'the body stays seated').toBe(0);
    none(s.failures, 'the seated body under move and jump');
  }, TIMEOUT);

  test(`${AC[3]} a planted controller that applies them (--planted ${PLANTS.seatedAppliesMoves}) moves it off the seat and fails, naming the step`, () => {
    const s = seatedInputs(PLANTS.seatedAppliesMoves);
    caught(s.failures, `--planted ${PLANTS.seatedAppliesMoves}`);
    expect(s.failures[0], 'the failure names the step').toMatch(/at step \d+/);
  }, TIMEOUT);
});
