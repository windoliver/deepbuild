import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, none, useDir, useGpu, type Picture } from '../2773/helpers.ts';
import { FRAME, glassSheet, type Side } from './fixtures.ts';
import { AC, realtimeAndFinal, squareMean, within, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIDES: Side[] = ['front', 'back'];
const colorOf = (picture: Picture): number[] => [0, 1, 2].map((c) => squareMean(picture, FRAME[0], 0, 0, c));
const told = (color: number[]): string => color.map((v) => v.toFixed(2)).join(', ');

function sidesOff(planted?: Planted): string[] {
  const out = dir();
  return SIDES.flatMap((side) => {
    const seen = `glass_sheet seen from its ${side}`;
    const [drawn, traced] = realtimeAndFinal(gpu(), out, glassSheet(out, side), seen, planted).map(colorOf);
    if (traced!.every((v, c) => within(0.05, v, drawn![c]!))) return [];
    return [`${seen} reads ${told(traced!)} in the final and ${told(drawn!)} in the real-time frame, more than 5% apart`];
  });
}

describe(`${AC[1]} an open sheet with transmission 1 and base color [1, 0.5, 0.25] before a white glowing wall`, () => {
  it(`${AC[1]} the sheet in a final is within 5% of the real-time frame in each channel, from its front and from its back`, () => {
    none(sidesOff(), 'the glass sheet');
  }, TIMEOUT);

  it(`${AC[1]} a planted final that takes the sheet for a solid's face reads 0.43 from its front and 2.16 from its back, naming the part`, () => {
    const failures = sidesOff('final_takes_sheet_for_solid');
    failsNaming(failures, 'glass_sheet seen from its front reads 0.43', '--planted final_takes_sheet_for_solid');
    failsNaming(failures, 'glass_sheet seen from its back reads 2.16', '--planted final_takes_sheet_for_solid');
  }, TIMEOUT);
});
