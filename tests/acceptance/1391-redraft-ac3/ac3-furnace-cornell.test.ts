import { describe, expect, it } from 'vitest';
import { pathTraceBlocks } from '../1391/cornell.ts';
import { CORNELL_SIZE, FURNACE_SIZE, cornellDoc, cornellScene, furnaceDoc } from '../1391/fixtures.ts';
import {
  AC, LIT_ONLY_IN_THE_FINAL, TILE, TIMEOUT, finalCall, fmt, frameAt, framesOf, linearOf, none, runFinals, tileMapsOf, uniformHdr, useDir, useGpu, writeJson,
} from '../1391/helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[3]} the white furnace and the Cornell box with stopping on`, () => {
  it(`${AC[3]} every pixel of the diffuse white furnace is 1 within 1% after tiles stop early`, () => {
    const out = dir(); const env = uniformHdr(out); const what = 'the stopped furnace'; const ceiling = 2048;
    const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'furnace', furnaceDoc(env.sha)), { path: { samples: ceiling, stop: { noise: 1e-6 } }, size: FURNACE_SIZE, assets: [env] })]);
    const img = linearOf(out, frameAt(framesOf(reply!, what), 0, what), FURNACE_SIZE, what);
    expect(tileMapsOf(out, reply!, 0, FURNACE_SIZE, what).summary.min, 'a tile of the furnace stops early').toBeLessThan(ceiling);
    const off: string[] = [];
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) for (let c = 0; c < 3; c++) if (!(Math.abs(img.at(x, y, c) - 1) <= 0.01)) off.push(`pixel (${x}, ${y}) ${'rgb'[c]}: ${fmt(img.at(x, y, c))}`);
    none(off, `${off.length} pixel channels of the stopped furnace are off 1 by more than 1%`);
  }, TIMEOUT);

  it(`${AC[3]} the mean of every 16 × 16 block of the Cornell box is within 1% of the f64 CPU path tracer after tiles stop early`, () => {
    const out = dir(); const env = uniformHdr(out); const what = 'the stopped Cornell box'; const ceiling = 4096;
    const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'cornell', cornellDoc(env.sha)), { path: { samples: ceiling, stop: { noise: 0.03 } }, size: CORNELL_SIZE, assets: [env], match: LIT_ONLY_IN_THE_FINAL })]);
    const img = linearOf(out, frameAt(framesOf(reply!, what), 0, what), CORNELL_SIZE, what);
    expect(tileMapsOf(out, reply!, 0, CORNELL_SIZE, what).summary.min, 'a tile of the Cornell box stops early').toBeLessThan(ceiling);
    const failures: string[] = [];
    pathTraceBlocks(cornellScene(), TILE, 4_194_304, 1391).forEach((row, by) => row.forEach((want, bx) => want.forEach((r, c) => {
      let g = 0;
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) g += img.at(bx * TILE + x, by * TILE + y, c) / TILE ** 2;
      if (!(Math.abs(g - r) <= 0.01 * r)) failures.push(`block (${bx}, ${by}) ${'rgb'[c]}: ${fmt(g)} against the CPU path tracer's ${fmt(r)}`);
    })));
    none(failures, 'the stopped Cornell box against the f64 CPU path tracer');
  }, TIMEOUT);
});
