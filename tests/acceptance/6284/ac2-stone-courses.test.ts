import { describe, it } from 'vitest';
import { TIMEOUT, failsNaming, fmt, none, useDir, useGpu } from '../2773/helpers.ts';
import { WALL_SIZE, stoneWall } from './fixtures.ts';
import { AC, nearlyAlike, realtimeAndFinal, squareMean, within, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const BLOCKS = 8;
const BLOCK_PX = WALL_SIZE[0] / BLOCKS;
const PLACES = Array.from({ length: BLOCKS ** 2 }, (_, k): [number, number] => [k % BLOCKS, Math.floor(k / BLOCKS)]);

function blocksOff(planted?: Planted): string[] {
  const out = dir();
  const [realtime, final] = realtimeAndFinal(gpu(), out, stoneWall(out), 'stone_wall', planted);
  return [0, 1, 2].flatMap((c) => {
    const [drawn, traced] = [realtime, final].map((picture) => PLACES.map(([column, row]) => squareMean(picture, BLOCK_PX, column, row, c)));
    const read = nearlyAlike(traced!) ? 'one flat color' : 'a pattern';
    return PLACES.flatMap(([column, row], k) => (within(0.05, traced![k]!, drawn![k]!) ? []
      : [`stone_wall reads ${read} in the final: block (${column}, ${row}) averages ${fmt(traced![k]!)} in ${'rgb'[c]}, and ${fmt(drawn![k]!)} in the real-time frame, more than 5% apart`]));
  });
}

describe(`${AC[2]} a wall with pattern: stone_courses under a sun with no angle`, () => {
  it(`${AC[2]} the wall in a final equals the real-time frame within 5% on the means of 64 blocks`, () => {
    none(blocksOff(), 'the wall\'s blocks');
  }, TIMEOUT);

  it(`${AC[2]} a planted final without the pattern reads one flat color, naming the part`, () => {
    failsNaming(blocksOff('final_without_pattern'), 'stone_wall reads one flat color', '--planted final_without_pattern');
  }, TIMEOUT);
});
