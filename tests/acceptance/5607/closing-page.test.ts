import { describe, expect, it } from 'vitest';
import { AC, ODD_SECOND_DRAW, SET, TIMEOUT, continuousPlay, failsNaming, freshSeek, none, secondDrawInShards, useShow, useTemp } from './helpers.ts';

const show = useShow([SET]);
const temp = useTemp();

describe('a closing 3D page with text, glass, a glow, ink edges and a label over it, 1440 × 948 at 60 fps', () => {
  it(`${AC[1]} a frame near the end has the fresh seek's raw bytes by continuous play from the start and by both draws of an export in three shards`, () => {
    const reference = freshSeek(show.bin(SET), temp());
    expect(reference.length, 'the fresh seek kept one 1440 × 948 BGRA8 picture').toBe(1440 * 948 * 4);
    none([...continuousPlay(show.bin(SET), temp(), reference), ...secondDrawInShards(show.bin(SET), temp(), reference)], 'the frame near the end');
  }, TIMEOUT);

  it(`${AC[1]} a frame that draws differently once the run has drawn it before fails the comparison, naming how many pixels differ and the box that holds them`, () => {
    const reference = freshSeek(show.bin(SET), temp(), true);
    failsNaming(continuousPlay(show.bin(SET), temp(), reference, true), ODD_SECOND_DRAW, 'continuous play after an earlier draw of the frame');
  }, TIMEOUT);
});
