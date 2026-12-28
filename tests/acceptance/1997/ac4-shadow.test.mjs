import assert from 'node:assert/strict';
import test from 'node:test';
import { blocked, probe } from './drive.mjs';
import { fitProblems, refusalProblems } from './judges.mjs';

const AC = 'AC4 #1997.027a3102';
const TIMEOUT = 90 * 60_000;

const none = (problems, what) => assert.equal(problems.length, 0, `${what}:\n  ${problems.join('\n  ')}`);

test(`${AC} a shadow-casting sun whose direction has zero length at t = 1s is refused at check, naming the light and the time`, { timeout: TIMEOUT }, async () => {
  const { refusal } = (await probe('shadow')).json;
  if (refusal.blocked) blocked(refusal.blocked);
  assert.equal(refusal.steady.ok, true, `the same document with no zero-length direction checks clean: ${JSON.stringify(refusal.steady.issues).slice(0, 800)}`);
  none(refusalProblems(refusal.flattened, 'lamp', refusal.zero_at), 'check of the sun flattened to zero length at 1s');
});

test(`${AC} suns shining straight down and straight along each world axis each fit a finite matrix, and a zero toward gives no non-finite matrix`, { timeout: TIMEOUT }, async () => {
  const { fits } = (await probe('shadow')).json;
  const zero = fits.zero_toward && fits.zero_toward.finite === false ? [`light_clip with a zero toward returns a non-finite matrix: ${JSON.stringify(fits.zero_toward.clip)}`] : [];
  none([...fitProblems(fits.axes), ...zero], 'the shadow fits');
});

test(`${AC} a planted unguarded normalize in the shadow fit puts a non-finite value in the matrix for one of those suns and fails, naming it`, { timeout: TIMEOUT }, async () => {
  const problems = fitProblems((await probe('shadow')).json.fits.axes, 'planted_finite');
  assert.ok(problems.some((p) => /the shadow fit for sun_(down|plus_y) .*not finite/.test(p)), `the judge must fail the planted fit, naming the sun: ${problems.join(' | ')}`);
});
