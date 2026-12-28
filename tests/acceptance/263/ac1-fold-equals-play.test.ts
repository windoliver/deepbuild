import { describe, expect, it } from 'vitest';
import {
  AC, KEY, failsNaming, firstDifference, floorDoc, floorStamps, framesNumbered, layerOf, paintOn, painted, requireGpu, run, useBin, useOut, view3dCall, view3dFrames, writeJson,
  type Layer, type Planted, type V3Frame,
} from './helpers.ts';

const bin = useBin();
const out = useOut();
const SECONDS = 180;
const TIMES = Array.from({ length: 20 }, (_, k) => 9 * (k + 1) - 4.5);
const SIDE = 2048;

function foldProblems(planted?: Planted): string[] {
  const dir = out();
  const stamps = floorStamps(10_000, SECONDS * 60, 2, 263);
  const doc = writeJson(dir, 'ten-thousand.json', floorDoc('ten-thousand-263', stamps, SECONDS + 1));
  const at60 = TIMES.map((t) => t * 60);
  const at144 = TIMES.map((t) => t * 144);
  const reversed = [...at60].reverse();
  const seeks = reversed.map((to, i) => ({ after: i === 0 ? SECONDS * 60 : reversed[i - 1]!, to }));
  const calls = [
    view3dCall({ doc, fps: 60, frames: SECONDS * 60 + 1 + TIMES.length, seeks, capture: at60, read: [KEY] }),
    view3dCall({ doc, fps: 144, frames: SECONDS * 144 + 1, capture: at144, read: [KEY] }),
    ...at60.map((from) => view3dCall({ doc, fps: 60, from, frames: 1, fold: 'reverse', capture: [from], read: [KEY] })),
  ];
  const replies = run(bin(), dir, calls, planted);
  const sixty = view3dFrames(replies[0]!, 'the 60 Hz play and its seeks');
  const fast = view3dFrames(replies[1]!, 'the 144 Hz play');
  const problems: string[] = [];
  let before: Layer | null = null;
  TIMES.forEach((t, k) => {
    const canonical = framesNumbered(sixty, at60[k]!).filter((f) => paintOn(f, `the 60 Hz run at t = ${t} s`).canonical);
    expect(canonical.length, `at t = ${t} s the 60 Hz run drew frame ${at60[k]} canonical twice, played and sought`).toBe(2);
    const want = layerOf(dir, canonical[0]!, `the 60 Hz play at t = ${t} s`);
    if (painted(want) < 1000) problems.push(`at t = ${t} s the 60 Hz play's layer holds only ${painted(want)} painted texels`);
    if (before && before.hash === want.hash) problems.push(`at t = ${t} s the 60 Hz play's layer equals the one 9 s before`);
    before = want;
    const way = (what: string, f: V3Frame | undefined): void => {
      expect(f, `${what} drew its frame at t = ${t} s`).toBeDefined();
      const got = layerOf(dir, f!, what);
      if (got.hash !== want.hash) problems.push(`at t = ${t} s, ${what} (frame ${f!.frame}) differs from the 60 Hz play: ${firstDifference(got, want, SIDE)}`);
    };
    way('the seek', canonical[1]);
    way('the 144 Hz play', framesNumbered(fast, at144[k]!)[0]);
    way('the fold in reverse order', view3dFrames(replies[2 + k]!, `the fold in reverse order at t = ${t} s`).find((f) => f.frame === at60[k]));
  });
  return problems;
}

describe(`${AC[1]} a fold in one pass equals play, at any rate, after any seek and in any order`, () => {
  it(`${AC[1]} 10,000 stamps over 180 s played at 60 and 144 Hz, seeked to 20 sampled times and folded once in reverse order give one layer hash at each time`, () => {
    requireGpu();
    expect(foldProblems()).toEqual([]);
  }, 3_600_000);

  it(`${AC[1]} a planted fold that blends a growing stamp over itself at every frame (--planted paint_blends_growing_stamp) differs at 60 and 144 Hz and fails, naming the stamp`, () => {
    requireGpu();
    failsNaming(foldProblems('paint_blends_growing_stamp'), [/the 144 Hz play \(frame \d+\) differs from the 60 Hz play: .*stamp \d+/], 'the planted paint_blends_growing_stamp');
  }, 3_600_000);

  it(`${AC[1]} a planted fold that stores the last stamp drawn (--planted paint_stores_last_stamp) differs in reverse order and fails, naming the stamp`, () => {
    requireGpu();
    failsNaming(foldProblems('paint_stores_last_stamp'), [/the fold in reverse order \(frame \d+\) differs from the 60 Hz play: .*stamp \d+/], 'the planted paint_stores_last_stamp');
  }, 3_600_000);
});
