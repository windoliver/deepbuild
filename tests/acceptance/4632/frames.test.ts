import { describe, expect, it } from 'vitest';
import { countFrames, expectFramesInOrder, keepProof, madeAfterFirstProblems, separateItemsDoc, useBuild, useOut, type Planted4632 } from './helpers.ts';

const bin = useBuild();
const out = useOut();
const ORBIT_S = 60;
const ORBIT_FRAMES = ORBIT_S * 60;
const SHORT_S = 1;

function separateItems(seconds: number, planted?: Planted4632) {
  return countFrames(bin(), out(), 'separate-items', separateItemsDoc(), seconds, planted);
}

function expectFailsNamingSecondFrame(planted: Planted4632, key: 'textures' | 'samplers'): void {
  const frames = separateItems(SHORT_S, planted);
  const second = frames[1];
  expect(second?.frame, 'the second frame is frame 1').toBe(1);
  expect(second![key], `planted ${planted} makes one ${key.slice(0, -1)} in the second frame`).toBe(1);
  expect(madeAfterFirstProblems(frames).join('\n'), 'it fails, naming the frame and the count').toMatch(new RegExp(`\\bframe 1\\b[^\\n]*\\bmakes 1 ${key}\\b`));
}

describe('AC1 every frame after the first makes 0 textures and 0 samplers', () => {
  it('AC1 over the 60 s orbit of separate-items on the noop lane every frame after the first makes 0 textures and 0 samplers', () => {
    const frames = separateItems(ORBIT_S);
    keepProof('separate-items-orbit', frames);
    expectFramesInOrder(frames, ORBIT_FRAMES, 'the 60 s orbit');
    expect(madeAfterFirstProblems(frames), 'no texture and no sampler made after the first frame').toEqual([]);
  }, 1_800_000);

  it('AC1 planted texture_per_frame makes 1 texture in the second frame and fails, naming the count and the frame', () => {
    expectFailsNamingSecondFrame('texture_per_frame', 'textures');
  }, 1_800_000);
});

describe('AC2 a sampler a frame fails; a view of a kept texture a frame passes and is read', () => {
  it('AC2 planted sampler_per_frame makes 1 sampler in the second frame and fails, naming the count and the frame', () => {
    expectFailsNamingSecondFrame('sampler_per_frame', 'samplers');
  }, 1_800_000);

  it('AC2 planted view_per_frame passes with 0 textures and 0 samplers, its views in each frame\'s reading', () => {
    const frames = separateItems(SHORT_S, 'view_per_frame');
    expect(frames.length, 'the 1 s orbit has more than one frame').toBeGreaterThan(1);
    expect(madeAfterFirstProblems(frames), 'a view of a kept texture is no texture made').toEqual([]);
    const missing = frames.slice(1).filter((f) => f.texture_views < 1).map((f) => `frame ${f.frame} reads ${f.texture_views} views`);
    expect(missing, 'every frame after the first reads the view it made').toEqual([]);
  }, 1_800_000);
});
