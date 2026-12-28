import { expect, it } from 'vitest';
import { builtShapesCall, show } from '../927/helpers.ts';
import { MANY_PLANES, MAX_HULLS, bodyAsset, hullsScene, mergedCar, mergedCarTriangles, planesOf } from './bodies.ts';
import { AC, TIMEOUT, hullsIn, shipped, withinBudget } from './helpers.ts';

it(`${AC[2]} a body of 768 triangles in 768 planes is cut into 2 to 8 hulls within 2 s of CPU time`, () => {
  expect([MANY_PLANES.triangles.length, planesOf(MANY_PLANES).size], 'the body\'s triangles and planes').toEqual([768, 768]);
  const answer = shipped(builtShapesCall(hullsScene(bodyAsset(MANY_PLANES))));
  expect(answer.trap, 'no trap').toBeUndefined();
  if (answer.reply) expect(hullsIn(answer.reply, MAX_HULLS).children.length, 'a cabin on a hull takes two hulls or more').toBeGreaterThan(1);
  withinBudget(answer, 2);
}, TIMEOUT);

it(`${AC[3]} #1616's car with its wheels merged into its body, 5,844 triangles, is answered with hulls or a refusal, and no trap, within 10 s of CPU time`, () => {
  expect(mergedCarTriangles(), 'the merged body\'s triangles').toBe(5844);
  const answer = shipped(builtShapesCall(hullsScene(mergedCar())));
  expect(answer.trap, 'no trap').toBeUndefined();
  if (answer.reply?.['ok'] === true) hullsIn(answer.reply, MAX_HULLS);
  else if (answer.reply) expect(answer.reply['issues'], `a refusal says why: ${show(answer.reply)}`).toEqual(expect.arrayContaining([expect.objectContaining({ severity: 'error', what: expect.stringMatching(/\w/) })]));
  withinBudget(answer, 10);
}, TIMEOUT);
