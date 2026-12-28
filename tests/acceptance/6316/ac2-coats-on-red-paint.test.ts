import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu, type Picture } from '../2773/helpers.ts';
import { within } from '../6284/helpers.ts';
import { wholeBall, type Part } from './fixtures.ts';
import { AC, channelsApart, readBothFrames, type Planted, type Reading } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const COATS: Part[] = ['red paint under a coat of roughness 0.03', 'red paint under a coat of roughness 0.1', 'red paint under a coat of roughness 0.3'];
const BLUE = 2;
const SIDES = ['left', 'right', 'top', 'bottom'] as const;
interface MirrorImage { peak: number; edges: Record<(typeof SIDES)[number], number> }

function mirrorImageOf(picture: Picture): MirrorImage {
  const middle = picture.width / 2;
  let peak = 0;
  for (let y = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++) peak = Math.max(peak, picture.at(x, y, BLUE));
  const across = (x: number): number => picture.at(x, middle, BLUE);
  const down = (y: number): number => picture.at(middle, y, BLUE);
  const whereItFallsToHalf = (light: (at: number) => number, step: 1 | -1): number => {
    let at = middle;
    while (light(at) > peak / 2) at += step;
    const [inside, outside] = [light(at - step), light(at)];
    return at - (step * (peak / 2 - outside)) / (inside - outside);
  };
  return { peak, edges: { left: whereItFallsToHalf(across, -1), right: whereItFallsToHalf(across, 1), top: whereItFallsToHalf(down, -1), bottom: whereItFallsToHalf(down, 1) } };
}

function mirrorImageOff({ what, realtime, final }: Reading): string[] {
  const [read, asked] = [mirrorImageOf(realtime), mirrorImageOf(final)]; const image = `the lamp's mirror image on ${what}`;
  return [
    ...(within(0.1, read.peak, asked.peak) ? [] : [`${image} has its peak at ${fmt(read.peak)} in the real-time frame and at ${fmt(asked.peak)} in a final: more than 10% apart`]),
    ...SIDES.flatMap((side) => (Math.abs(read.edges[side] - asked.edges[side]) <= 2 ? []
      : [`${image} has its ${side} edge at pixel ${fmt(read.edges[side])} in the real-time frame and at ${fmt(asked.edges[side])} in a final: more than 2 px apart`])),
  ];
}

function coatsOff(planted?: Planted): string[] {
  const out = dir();
  const readings = readBothFrames(gpu(), out, COATS.map((coat) => wholeBall(out, coat, 'the 1 × 1 m lamp')), planted);
  return [...channelsApart(0.05, readings), ...mirrorImageOff(readings[0]!)];
}

describe(`${AC[2]} a ball of red paint under coats of roughness 0.03, 0.1 and 0.3, lit by the 1 × 1 m lamp`, () => {
  it(`${AC[2]} each channel's mean is within 5% of a final's, and the 0.03 coat mirrors the lamp with its peak within 10% and its edges within 2 px`, () => {
    none(coatsOff(), 'the three coats');
  }, TIMEOUT);

  it(`${AC[2]} a planted program that shades from the lamp's one nearest point fails, naming the two smooth coats and the mirror image's peak`, () => {
    const failures = coatsOff('softbox_from_its_nearest_point');
    for (const name of [`${COATS[0]!} under the 1 × 1 m lamp, in`, `${COATS[1]!} under the 1 × 1 m lamp, in`, `the lamp's mirror image on ${COATS[0]!} under the 1 × 1 m lamp has its peak`]) {
      failsNaming(failures, name, '--planted softbox_from_its_nearest_point');
    }
  }, TIMEOUT);
});
