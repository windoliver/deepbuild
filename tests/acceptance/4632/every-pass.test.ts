import { describe, expect, it } from 'vitest';
import { countFrames, expectFramesInOrder, keepProof, madeAfterFirstProblems, sceneDoc, useBuild, useOut } from './helpers.ts';

const bin = useBuild();
const out = useOut();
const FRAMES = 300;
const SECONDS = FRAMES / 60;
const BURNS = ['burn-a', 'burn-b'];

describe('AC5 the every-pass scene\'s 300 frames are read for textures, samplers, views and waits', () => {
  it('AC5 drawing #1903\'s every-pass scene for 300 frames on the noop lane reads each frame\'s textures, samplers, views and waits, with no texture or sampler made after the first', () => {
    const frames = countFrames(bin(), out(), 'every-pass', sceneDoc({ burns: BURNS }), SECONDS);
    const kept = keepProof('every-pass-300', frames);
    expectFramesInOrder(frames, FRAMES, `the every-pass scene's 300 frames, kept at ${kept}`);
    expect(madeAfterFirstProblems(frames), 'a texture or a sampler a frame is fixed in this change').toEqual([]);
  }, 1_800_000);

  it('AC5 planted texture_per_frame on the every-pass scene reads 1 texture in the second frame and fails, naming it', () => {
    const frames = countFrames(bin(), out(), 'every-pass', sceneDoc({ burns: BURNS }), 1, 'texture_per_frame');
    expect(frames[1]?.textures, 'the second frame makes the planted texture').toBe(1);
    expect(madeAfterFirstProblems(frames).join('\n')).toMatch(/\bframe 1\b[^\n]*\bmakes 1 textures\b/);
  }, 1_800_000);
});
