import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, finalCall, linearOf, none, useDir, useGpu } from '../2773/helpers.ts';
import { ONE_SUN_ON_THE_OPEN_FLOOR, POST_SIZE, postBetweenTwoSuns } from './fixtures.ts';
import { AC, runPlanted, squareMean, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const BLOCK_PX = 8;
const MIDDLE_ROW = 8;
const COLUMNS = { left: 1, right: 14 };
type Side = keyof typeof COLUMNS;
const SIDES: Side[] = ['left', 'right'];
const SUNS: { sun: string; from: Side; away: Side; channel: number }[] = [
  { sun: 'first_sun', from: 'right', away: 'left', channel: 0 },
  { sun: 'second_sun', from: 'left', away: 'right', channel: 1 },
];

function shadowsOff(planted?: Planted): string[] {
  const out = dir();
  const [reply] = runPlanted(gpu(), out, [finalCall(postBetweenTwoSuns(out), { samples: 64 })], planted);
  const floor = linearOf(out, reply!, POST_SIZE, 'the post between two suns in a final');
  return SUNS.flatMap(({ sun, from, away, channel }) => {
    const light = SIDES.map((side) => squareMean(floor, BLOCK_PX, COLUMNS[side], MIDDLE_ROW, channel));
    const dark = SIDES.filter((_, k) => light[k]! < ONE_SUN_ON_THE_OPEN_FLOOR / 2);
    if (dark.join() === away) return [];
    return [`${sun} shines from the post's ${from} and drops its shadow on ${dark.map((side) => `the ${side}`).join(' and ') || 'neither side'}: 0.8 m from the post its light reads ${light.map((v, k) => `${v.toFixed(3)} on the ${SIDES[k]}`).join(' and ')}`];
  });
}

describe(`${AC[2]} a post on a floor between a red sun on its right and a green sun on its left`, () => {
  it(`${AC[2]} each sun's shadow falls in a final on the side away from that sun`, () => {
    none(shadowsOff(), 'the post\'s shadows');
  }, TIMEOUT);

  it(`${AC[2]} a planted final that drops both shadows on the left fails, naming the second sun`, () => {
    failsNaming(shadowsOff('final_lights_every_sun_from_the_first'), 'second_sun shines from the post\'s left and drops its shadow on the left', '--planted final_lights_every_sun_from_the_first');
  }, TIMEOUT);
});
