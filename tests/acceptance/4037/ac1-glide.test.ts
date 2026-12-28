import { describe, it } from 'vitest';
import {
  CRITERIA, ISSUE_FIELDS, SLIDES, TIMEOUT, ask, bakeCall, flatField, flatFloor, glideFailures, glideOf, meshShape, none, prebuild,
  slideName, slideStates, slideWorld,
} from './helpers.ts';

prebuild();

describe(`${CRITERIA[1]} a 1 m cube and a 0.5 m sphere slide at 10 m/s across flat internal edges with no bounce and no slowdown`, () => {
  it(`${CRITERIA[1]} on the flat 20-triangle floor mesh, discrete and CCD, neither bounces over 1e-4 m nor drops below 10 m/s across every internal edge`, () => {
    const floor = meshShape(flatFloor(), ISSUE_FIELDS);
    const replies = ask(SLIDES.map((s) => bakeCall(slideWorld(floor, s.mover, s.ccd))));
    const failures = SLIDES.flatMap((s, i) => {
      const what = slideName('the 20-triangle floor mesh', s);
      return glideFailures(glideOf(slideStates(replies[i], what)), what);
    });
    none(failures, 'the slides on the 20-triangle floor mesh');
  }, TIMEOUT);

  it(`${CRITERIA[1]} on a flat heightfield with the default edge fields, discrete and CCD, neither bounces over 1e-4 m nor drops below 10 m/s across every internal edge`, () => {
    const field = flatField();
    const replies = ask(SLIDES.map((s) => bakeCall(slideWorld(field, s.mover, s.ccd))));
    const failures = SLIDES.flatMap((s, i) => {
      const what = slideName('the flat heightfield', s);
      return glideFailures(glideOf(slideStates(replies[i], what)), what);
    });
    none(failures, 'the slides on the flat heightfield');
  }, TIMEOUT);
});
