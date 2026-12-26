import { expect, it } from 'vitest';
import { agreeCall, agreePasses, agreedOf, builtShapesCall } from '../927/helpers.ts';
import { BODY, CROWNED, MAX_HULLS, bodyAsset, hullsScene } from './bodies.ts';
import { worstGap } from './gap.ts';
import { AC, TIMEOUT, hullsIn, shippedReply } from './helpers.ts';

const WITHIN = 0.005;
const cutInto = (maxHulls: number) => {
  const scened = hullsScene(bodyAsset(CROWNED), { maxHulls });
  return { scened, hulls: hullsIn(shippedReply(builtShapesCall(scened)), maxHulls).children };
};

it(`${AC[1]} a cabin on a hull, both with 0.03 m of crown on each panel, passes physics.agree within 5 mm at 8 hulls, and rays cast here at every side read no more than 5 mm between the drawn body and those hulls`, () => {
  const { scened, hulls } = cutInto(MAX_HULLS);
  expect(hulls.map((points) => points.length).filter((n) => n > 64), 'hulls of more than 64 points').toEqual([]);
  agreePasses(agreedOf(shippedReply({ ...agreeCall(scened, [BODY]), tolerance: WITHIN }), 'the crowned body'), 'the crowned body');
  const worst = worstGap(CROWNED, hulls);
  expect(worst.metres, `the largest gap: ${JSON.stringify(worst)}`).toBeLessThanOrEqual(WITHIN);
}, TIMEOUT);

it(`${AC[1]} the same body in one hull, which bridges the hollow in front of the cabin, reads more than 5 mm on the same rays`, () => {
  expect(worstGap(CROWNED, cutInto(1).hulls).metres).toBeGreaterThan(WITHIN);
}, TIMEOUT);
