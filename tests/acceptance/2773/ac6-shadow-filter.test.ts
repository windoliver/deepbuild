import { describe, it } from 'vitest';
import { STAINED, stainedFloor } from './fixtures.ts';
import { AC, TIMEOUT, failsNaming, finalCall, fmt, linearOf, none, realtimeCall, runTraced, useDir, useGpu, type Picture, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const BLOCKS = 8;
const BLOCK_PX = STAINED.size[0] / BLOCKS;

function blockMean(picture: Picture, column: number, row: number, c: number): number {
  let sum = 0;
  for (let y = row * BLOCK_PX; y < (row + 1) * BLOCK_PX; y++) for (let x = column * BLOCK_PX; x < (column + 1) * BLOCK_PX; x++) sum += picture.at(x, y, c);
  return sum / BLOCK_PX ** 2;
}
function blocksApart(planted?: Planted): string[] {
  const out = dir(); const floor = stainedFloor(out); const failures: string[] = [];
  const [realtime, final] = runTraced(gpu(), out, [realtimeCall(floor), finalCall(floor, { samples: 64, bounces: 1 })], planted)
    .map((reply, k) => linearOf(out, reply, floor.size, k === 0 ? 'the stained floor in real time' : 'the stained floor\'s final'));
  for (let row = 0; row < BLOCKS; row++) for (let column = 0; column < BLOCKS; column++) for (let c = 0; c < 3; c++) {
    const [drawn, traced] = [blockMean(realtime!, column, row, c), blockMean(final!, column, row, c)];
    if (!(Math.abs(traced / drawn - 1) <= 0.05)) failures.push(`the shadow of pane: block (${column}, ${row}) of the floor averages ${fmt(traced)} in ${'rgb'[c]} in the final and ${fmt(drawn)} in the real-time frame, more than 5% apart`);
  }
  return failures;
}

describe(`${AC[6]} a colored pane with a shadow_filter pattern over a white floor`, () => {
  it(`${AC[6]} the floor's pattern in a final equals the real-time frame's within 5% on the means of 64 blocks`, () => {
    none(blocksApart(), 'the floor\'s blocks');
  }, TIMEOUT);

  it(`${AC[6]} a planted final that leaves the filter out lays one even tint, naming the part`, () => {
    failsNaming(blocksApart('final_drops_shadow_filter'), 'shadow of pane', '--planted final_drops_shadow_filter');
  }, TIMEOUT);
});
