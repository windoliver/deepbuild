import { describe, expect, it } from 'vitest';
import { CORNELL_SIZE, FURNACE_SIZE, cornellDoc, cornellScene, diffuseFurnaceDoc } from './fixtures.ts';
import {
  AC, TIMEOUT, failsNaming, finalCall, finalOf, fmt, frameAt, framesOf, furnaceFailures, idsOf, linearOf, none, runFinals, sub, uniformHdr, useDir,
  useGpu, writeJson, type Planted, type Rgb32,
} from './helpers.ts';
import { pathTraceBlocks, type V3 } from './reference.ts';

const gpu = useGpu();
const dir = useDir();

function diffuseFurnace(planted?: Planted): string[] {
  const out = dir(); const env = uniformHdr(out); const doc = diffuseFurnaceDoc(env.sha);
  const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'furnace', doc), { path: { samples: 1024 }, size: FURNACE_SIZE, store: sub(out, 'store'), assets: { [env.sha]: env.path } })], planted);
  const frame = frameAt(framesOf(reply!, 'the diffuse furnace'), 0, 'the diffuse furnace');
  expect(finalOf(reply!, 'the diffuse furnace').samples, 'the diffuse furnace traced 1,024 samples a pixel').toBe(1024);
  return furnaceFailures(linearOf(out, frame, FURNACE_SIZE, 'the diffuse furnace'), idsOf(out, frame, 'the diffuse furnace'), doc);
}
const BLOCK = 16;
function blockMeans(img: Rgb32): V3[][] {
  const rows: V3[][] = [];
  for (let by = 0; by < img.height / BLOCK; by++) {
    const row: V3[] = [];
    for (let bx = 0; bx < img.width / BLOCK; bx++) {
      const sum: V3 = [0, 0, 0];
      for (let y = by * BLOCK; y < (by + 1) * BLOCK; y++) for (let x = bx * BLOCK; x < (bx + 1) * BLOCK; x++) for (let c = 0; c < 3; c++) sum[c] = sum[c]! + img.at(x, y, c);
      row.push([sum[0] / BLOCK ** 2, sum[1] / BLOCK ** 2, sum[2] / BLOCK ** 2]);
    }
    rows.push(row);
  }
  return rows;
}

describe(`${AC[1]} the white furnace and the Cornell box`, () => {
  it(`${AC[1]} diffuse shapes of albedo 1, a bowl and a corner among them, in a uniform environment of radiance 1 render every pixel at 1 within 1% at 1,024 samples`, () => {
    none(diffuseFurnace(), 'the diffuse white furnace');
  }, TIMEOUT);

  it(`${AC[1]} a Cornell box at 4,096 samples matches the f64 CPU path tracer within 1% on the mean of every 16 × 16 block`, () => {
    const out = dir(); const env = uniformHdr(out);
    const [reply] = runFinals(gpu(), out, [finalCall(writeJson(out, 'cornell', cornellDoc(env.sha)), { path: { samples: 4096 }, size: CORNELL_SIZE, store: sub(out, 'store'), assets: { [env.sha]: env.path } })]);
    const got = blockMeans(linearOf(out, frameAt(framesOf(reply!, 'the Cornell box'), 0, 'the Cornell box'), CORNELL_SIZE, 'the Cornell box'));
    const want = pathTraceBlocks(cornellScene(), BLOCK, 4_194_304, 178);
    const failures: string[] = [];
    want.forEach((row, by) => row.forEach((ref, bx) => ref.forEach((r, c) => {
      const g = got[by]![bx]![c]!;
      if (!(Math.abs(g - r) <= 0.01 * r)) failures.push(`block (${bx}, ${by}) ${'rgb'[c]}: ${fmt(g)} against the CPU path tracer's ${fmt(r)}`);
    })));
    none(failures, 'the Cornell box against the f64 CPU path tracer');
  }, TIMEOUT);

  it(`${AC[1]} planted path_cut_short fails the white furnace`, () => {
    failsNaming(diffuseFurnace('path_cut_short'), ['bowl'], 'a final whose paths are cut short');
  }, TIMEOUT);

  it(`${AC[1]} planted roulette_without_reweight fails the white furnace`, () => {
    failsNaming(diffuseFurnace('roulette_without_reweight'), ['bowl'], 'a final whose roulette survivors keep their weight');
  }, TIMEOUT);
});
