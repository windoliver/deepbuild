import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu, type Picture } from '../2773/helpers.ts';
import { PANE_SIZE, redPaneBeforeAGlowingWall } from './fixtures.ts';
import { AC, nearlyAlike, realtimeAndFinal, squareMean, within, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const ROUGHNESSES = [0, 0.5];
const named = (roughness: number): string => `red_pane at roughness ${roughness}`;
const colorOf = (picture: Picture): number[] => [0, 1, 2].map((c) => squareMean(picture, PANE_SIZE[0], 0, 0, c));

function panesOff(planted?: Planted): string[] {
  const out = dir();
  return ROUGHNESSES.flatMap((roughness) => {
    const [drawn, traced] = realtimeAndFinal(gpu(), out, redPaneBeforeAGlowingWall(out, roughness), named(roughness), planted).map(colorOf);
    if (traced!.every((v, c) => within(0.05, v, drawn![c]!))) return [];
    return [`${named(roughness)} reads ${nearlyAlike(traced!) ? 'grey' : 'a color'} in the final: ${traced!.map(fmt).join(', ')}, and ${drawn!.map(fmt).join(', ')} in the real-time frame, more than 5% apart`];
  });
}

describe(`${AC[1]} a pane with transmission 1 and base color [1, 0.1, 0.1] before a white glowing wall`, () => {
  it(`${AC[1]} the pane in a final is within 5% of the real-time frame in each channel, at roughness 0 and 0.5`, () => {
    none(panesOff(), 'the red panes');
  }, TIMEOUT);

  it(`${AC[1]} a planted final whose glass ignores base color reads grey at both roughnesses, naming the part`, () => {
    const failures = panesOff('final_glass_ignores_base_color');
    for (const roughness of ROUGHNESSES) failsNaming(failures, `${named(roughness)} reads grey`, '--planted final_glass_ignores_base_color');
  }, TIMEOUT);
});
