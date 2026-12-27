import { describe, it } from 'vitest';
import { CHECKER, checkerWall } from './fixtures.ts';
import { AC, TIMEOUT, failsNaming, finalCall, fmt, linearOf, none, runTraced, useDir, useGpu, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const MAP = 'checker_wall (material sheet, maps.base_color)';

function pixelsOffTheMean(planted?: Planted): string[] {
  const out = dir(); const wall = checkerWall(out);
  const [reply] = runTraced(gpu(), out, [finalCall(wall, { samples: 64 })], planted);
  const picture = linearOf(out, reply!, wall.size, 'the checker wall\'s final');
  const failures: string[] = [];
  for (let y = 0; y < picture.height; y++) for (let x = 0; x < picture.width; x++) for (let c = 0; c < 3; c++) {
    const read = picture.at(x, y, c);
    if (!(Math.abs(read / CHECKER.mean - 1) <= 0.02)) failures.push(`the map of ${MAP}: pixel (${x}, ${y}) reads ${fmt(read)} in ${'rgb'[c]}, not the checker's mean ${CHECKER.mean} within 2%`);
  }
  return failures;
}

describe(`${AC[1]} a 4,096 px checker of one-texel cells on a wall 20 m away`, () => {
  it(`${AC[1]} every pixel of a final at 64 samples reads the checker's mean within 2%`, () => {
    none(pixelsOffTheMean(), 'the checker wall');
  }, TIMEOUT);

  it(`${AC[1]} a planted final that reads level 0 at every hit reads pixels more than 2% off, naming the map`, () => {
    failsNaming(pixelsOffTheMean('final_reads_level_0'), MAP, '--planted final_reads_level_0');
  }, TIMEOUT);
});
