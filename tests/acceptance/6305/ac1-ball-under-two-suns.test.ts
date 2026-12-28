import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu } from '../2773/helpers.ts';
import { BALL_SIZE, whiteBall, type Sun } from './fixtures.ts';
import { AC, realtimeAndFinal, squareMean, within, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
interface Means { realtime: number; final: number }

function meansUnder(suns: readonly Sun[], planted?: Planted): Means {
  const out = dir();
  const [realtime, final] = realtimeAndFinal(gpu(), out, whiteBall(out, suns), `white_ball under ${suns.join(' and ')}`, planted).map((picture) => squareMean(picture, BALL_SIZE[0], 0, 0, 0));
  return { realtime: realtime!, final: final! };
}
const agree = ({ realtime, final }: Means): boolean => within(0.02, final, realtime);
const told = ({ realtime, final }: Means): string => `${final.toFixed(2)} in the final and ${realtime.toFixed(2)} in the real-time frame`;

function sunsOff(planted?: Planted): string[] {
  const both = meansUnder(['first_sun', 'second_sun'], planted);
  if (agree(both)) return [];
  const first = meansUnder(['first_sun'], planted);
  const second = { realtime: both.realtime - first.realtime, final: both.final - first.final };
  return Object.entries({ first_sun: first, second_sun: second }).filter(([, light]) => !agree(light))
    .map(([sun, light]) => `white_ball under two suns averages ${told(both)}, more than 2% apart: ${sun} gives it ${told(light)}`);
}

describe(`${AC[1]} a rough white ball under two suns of π lx, one in front and 30° up, one 30° below and 60° round`, () => {
  it(`${AC[1]} the ball in a final averages within 2% of the real-time frame`, () => {
    none(sunsOff(), 'the ball under two suns');
  }, TIMEOUT);

  it(`${AC[1]} a planted final that lights it twice from the first sun's direction reads 1.40 against 1.09, naming the second sun`, () => {
    const failures = sunsOff('final_lights_every_sun_from_the_first');
    failsNaming(failures, 'averages 1.40 in the final and 1.09 in the real-time frame', '--planted final_lights_every_sun_from_the_first');
    failsNaming(failures, 'second_sun gives it 0.70 in the final', '--planted final_lights_every_sun_from_the_first');
  }, TIMEOUT);
});
