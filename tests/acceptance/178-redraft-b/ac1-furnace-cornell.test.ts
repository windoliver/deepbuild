import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, finalCall, finalOf, fmt, frameAt, framesOf, idsOf, linearOf, runFinals, sub, uniformHdr, useDir, useGpu, writeJson,
  type Ids, type Planted, type Rgb32, type V3,
} from '../178/helpers.ts';
import { referenceBlockMeans } from './cornell-reference.ts';
import { CORNELL_SIZE, FURNACE_SIZE, cornellBox, cornellDoc, whiteFurnaceDoc } from './scenes.ts';

const gpu = useGpu();
const dir = useDir();
const BLOCK = 16;
const REFERENCE_PATHS_PER_PIXEL_SIDE = 128;

function pixelsOffOne(img: Rgb32, ids: Ids): string[] {
  const byItem = new Map<string, { count: number; worst: number; at: string }>();
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) for (let c = 0; c < 3; c++) {
    const v = img.at(x, y, c);
    if (Math.abs(v - 1) <= 0.01) continue;
    const item = ids(x, y) ?? 'the environment'; const seen = byItem.get(item) ?? { count: 0, worst: 1, at: '' };
    seen.count += 1;
    if (!(Math.abs(seen.worst - 1) >= Math.abs(v - 1))) { seen.worst = v; seen.at = `(${x}, ${y}) ${'rgb'[c]}`; }
    byItem.set(item, seen);
  }
  return [...byItem].map(([item, s]) => `${item}: ${s.count} pixel channels off 1 by more than 1%, the worst ${fmt(s.worst)} at ${s.at}`);
}

function whiteFurnaceOffPixels(planted?: Planted): string[] {
  const out = dir(); const env = uniformHdr(out);
  const call = finalCall(writeJson(out, 'white-furnace', whiteFurnaceDoc(env.sha)), {
    path: { samples: 1024 }, size: FURNACE_SIZE, targets: ['linear', 'ids'], store: sub(out, 'store'), assets: { [env.sha]: env.path },
  });
  const [reply] = runFinals(gpu(), out, [call], planted);
  const frame = frameAt(framesOf(reply!, 'the white furnace'), 0, 'the white furnace');
  expect(finalOf(reply!, 'the white furnace').samples, 'the white furnace is traced at 1,024 samples').toBe(1024);
  return pixelsOffOne(linearOf(out, frame, FURNACE_SIZE, 'the white furnace'), idsOf(out, frame, 'the white furnace'));
}

function blockMeansOf(img: Rgb32): V3[][] {
  return Array.from({ length: img.height / BLOCK }, (_, by) => Array.from({ length: img.width / BLOCK }, (_, bx) => {
    const sum: V3 = [0, 0, 0];
    for (let y = by * BLOCK; y < (by + 1) * BLOCK; y++) for (let x = bx * BLOCK; x < (bx + 1) * BLOCK; x++) for (let c = 0; c < 3; c++) sum[c] = sum[c]! + img.at(x, y, c);
    return sum.map((s) => s / (BLOCK * BLOCK)) as V3;
  }));
}

describe(`${AC[1]} the white furnace and the Cornell box`, () => {
  it(`${AC[1]} a white furnace of albedo-1 diffuse shapes, a bowl and a corner among them, in a uniform environment of radiance 1 renders every pixel at 1 within 1% at 1,024 samples`, () => {
    const off = whiteFurnaceOffPixels();
    expect(off, `the white furnace:\n  ${off.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} a Cornell box at 4,096 samples matches a converged f64 CPU path tracer within 1% on the mean of every 16 × 16 block`, () => {
    const out = dir(); const env = uniformHdr(out);
    const call = finalCall(writeJson(out, 'cornell-box', cornellDoc(env.sha)), {
      path: { samples: 4096 }, size: CORNELL_SIZE, targets: ['linear'], store: sub(out, 'store'), assets: { [env.sha]: env.path },
    });
    const [reply] = runFinals(gpu(), out, [call]);
    expect(finalOf(reply!, 'the Cornell box').samples, 'the Cornell box is traced at 4,096 samples').toBe(4096);
    const traced = blockMeansOf(linearOf(out, frameAt(framesOf(reply!, 'the Cornell box'), 0, 'the Cornell box'), CORNELL_SIZE, 'the Cornell box'));
    const reference = referenceBlockMeans(cornellBox(), BLOCK, REFERENCE_PATHS_PER_PIXEL_SIDE, 178);
    const off: string[] = [];
    reference.forEach((row, by) => row.forEach((want, bx) => want.forEach((w, c) => {
      const got = traced[by]![bx]![c]!;
      if (!(Math.abs(got - w) <= 0.01 * w)) off.push(`block (${bx}, ${by}) ${'rgb'[c]}: the final ${fmt(got)}, the CPU path tracer ${fmt(w)}`);
    })));
    expect(off, `the Cornell box against the f64 CPU path tracer:\n  ${off.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted path_cut_short fails the white furnace`, () => {
    expect(whiteFurnaceOffPixels('path_cut_short').length, 'a final whose paths are cut short leaves pixels of the white furnace off 1 by more than 1%').toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[1]} planted roulette_without_reweight fails the white furnace`, () => {
    expect(whiteFurnaceOffPixels('roulette_without_reweight').length, 'a final whose roulette leaves survivors unweighted leaves pixels of the white furnace off 1 by more than 1%').toBeGreaterThan(0);
  }, TIMEOUT);
});
