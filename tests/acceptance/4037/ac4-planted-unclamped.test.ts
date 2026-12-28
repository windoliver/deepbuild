import { describe, expect, it } from 'vitest';
import {
  CRITERIA, ISSUE_FIELDS, JUMP, PLANTED, TIMEOUT, activeEdgesCall, ask, bakeCall, caught, flatFloor, glideFailures, glideOf, meshShape,
  prebuild, shapesOf, slideStates, slideWorld,
} from './helpers.ts';

prebuild();

describe(`${CRITERIA[4]} a program that never clamps contacts on inactive edges makes the sliding cube jump and fails criterion 1`, () => {
  it(`${CRITERIA[4]} --planted ${PLANTED} answers the same flags, yet the 1 m cube on the 20-triangle floor jumps over 2 mm and criterion 1's judge catches it`, () => {
    const w = slideWorld(meshShape(flatFloor(), ISSUE_FIELDS), 'cube', false);
    const [real] = ask([activeEdgesCall(w)]);
    const [flags, baked] = ask([activeEdgesCall(w), bakeCall(w)], PLANTED);
    expect(shapesOf(flags, `active_edges under --planted ${PLANTED}`)['floor']?.hash, 'the twin computes the same flags').toBe(shapesOf(real, 'active_edges')['floor']?.hash);
    const what = `the 1 m cube on the 20-triangle floor under --planted ${PLANTED}`;
    const glide = glideOf(slideStates(baked, what));
    expect(glide.rise, `${what} jumps more than ${JUMP} m at an internal edge`).toBeGreaterThan(JUMP);
    caught(glideFailures(glide, what), `--planted ${PLANTED}`);
  }, TIMEOUT);
});
