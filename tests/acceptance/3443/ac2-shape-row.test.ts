import { describe, expect, it } from 'vitest';
import { CRITERIA, PLANTED_AT, SHAPE_BODY, SHAPE_USE, STEPS, TIMEOUT, bake, nanRows, plant, said, withPlant, worldOf } from './helpers.ts';

withPlant();
const ID = CRITERIA.shape;

describe(`${ID} one collider's shape made non-finite between steps 10 and 11`, () => {
  it(`${ID} the bake writes one fault {kind: nan}, at step ${PLANTED_AT}, naming ${SHAPE_BODY} and its shape use ${SHAPE_USE}`, () => {
    const [reply] = plant([bake(worldOf('shape-3d'), STEPS)]);
    const rows = nanRows(reply, 'worlds/shape-3d.json');
    expect(rows, `the bake's fault {kind: nan} rows over ${STEPS} steps are ${said(rows)}, not one at step ${PLANTED_AT} naming ${SHAPE_BODY} and shape use ${SHAPE_USE}`).toEqual([{ step: PLANTED_AT, a: SHAPE_BODY, a_use: SHAPE_USE }]);
  },
  // deadline: the test build's first run after its build
  TIMEOUT);
});
